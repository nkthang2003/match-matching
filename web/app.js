const PROD_API_BASE = "https://match-matching-production.up.railway.app/api/v1";

function resolveApiBase() {
  if (window.location.port === "4000") return "/api/v1";
  const host = window.location.hostname || "";
  if (host === "match-matching-production.up.railway.app") return "/api/v1";
  const isLocal =
    window.location.protocol === "file:" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host);
  if (isLocal) {
    const protocol = window.location.protocol === "file:" ? "http:" : window.location.protocol;
    return `${protocol}//${host || "localhost"}:4000/api/v1`;
  }
  return PROD_API_BASE;
}

const API_BASE = resolveApiBase();
const STORAGE_KEYS = {
  access: "kp_admin_access_token",
  refresh: "kp_admin_refresh_token",
};

const state = {
  user: null,
  page: "overview",
  pendingComplexes: 0,
  filters: {
    complexes: { status: "", district: "", ownerId: "", search: "", page: 1, limit: 15 },
    users: { role: "", status: "", search: "", page: 1, limit: 15 },
    matches: { status: "", mode: "", search: "", page: 1, limit: 15 },
    bookings: { status: "", source: "", refundStatus: "", date: "", search: "", page: 1, limit: 15 },
  },
};

const PAGE_META = {
  overview: {
    title: "Tổng quan vận hành",
    subtitle: "Số liệu thời gian thực toàn hệ thống MatchMax",
  },
  complexes: {
    title: "Quản lý Cụm sân & Sân con",
    subtitle: "Duyệt cụm sân mới, điều chỉnh giờ mở/đóng cửa và bật/tắt sân",
  },
  users: {
    title: "Quản lý User",
    subtitle: "Phân quyền vai trò, tạm khóa tài khoản, tạo chủ sân và chỉnh điểm uy tín",
  },
  matches: {
    title: "Quản lý Kèo bóng",
    subtitle: "Theo dõi kèo đối đầu, nội bộ, tuyển vãng lai và xử lý sự cố kèo",
  },
  bookings: {
    title: "Đơn đặt sân toàn hệ thống",
    subtitle: "Tra cứu đơn online, khách vãng lai và khung giờ khóa sân",
  },
};

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatVnd(amount) {
  return `${Math.round(Number(amount || 0)).toLocaleString("vi-VN")}đ`;
}

function formatVnDateTime(iso) {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function showToast(message, type = "success") {
  const root = document.getElementById("toast-root");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function openModal(title, html) {
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-body").innerHTML = html;
  document.getElementById("modal-root").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modal-root").classList.add("hidden");
  document.getElementById("modal-body").innerHTML = "";
}

function getTokens() {
  return {
    access: localStorage.getItem(STORAGE_KEYS.access),
    refresh: localStorage.getItem(STORAGE_KEYS.refresh),
  };
}

function saveTokens(access, refresh) {
  if (access) localStorage.setItem(STORAGE_KEYS.access, access);
  if (refresh) localStorage.setItem(STORAGE_KEYS.refresh, refresh);
}

function clearTokens() {
  localStorage.removeItem(STORAGE_KEYS.access);
  localStorage.removeItem(STORAGE_KEYS.refresh);
}

async function refreshSession() {
  const { refresh } = getTokens();
  if (!refresh) return false;
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: refresh }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    const tokens = data.tokens ?? data;
    if (!tokens.accessToken || !tokens.refreshToken) return false;
    saveTokens(tokens.accessToken, tokens.refreshToken);
    return true;
  } catch {
    return false;
  }
}

async function apiFetch(path, options = {}, retried = false) {
  const { access } = getTokens();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
    ...(access ? { Authorization: `Bearer ${access}` } : {}),
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 401 && !retried && !path.startsWith("/auth/")) {
    const refreshed = await refreshSession();
    if (refreshed) return apiFetch(path, options, true);
    handleLogoutLocal();
    throw new Error("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error?.message || `Lỗi ${res.status}`);
  }
  return data;
}

function handleLogoutLocal() {
  clearTokens();
  state.user = null;
  document.getElementById("app-shell").classList.add("hidden");
  document.getElementById("login-view").classList.remove("hidden");
}

function showApp() {
  document.getElementById("login-view").classList.add("hidden");
  document.getElementById("app-shell").classList.remove("hidden");
  document.getElementById("admin-name").textContent = state.user.fullName;
  document.getElementById("admin-email").textContent = state.user.email;
  document.getElementById("admin-avatar").textContent = (
    state.user.fullName || "A"
  )
    .trim()
    .charAt(0)
    .toUpperCase();
  void refreshPendingBadge();
  navigate(state.page);
}

async function refreshPendingBadge() {
  try {
    const res = await apiFetch("/admin/complexes?status=PENDING&limit=1");
    updatePendingBadge(res.pagination?.total ?? 0);
  } catch {
    // ignore background badge refresh errors
  }
}

function updatePendingBadge(count) {
  state.pendingComplexes = count;
  const badge = document.getElementById("nav-pending-badge");
  if (count > 0) {
    badge.textContent = String(count);
    badge.classList.remove("hidden");
  } else {
    badge.classList.add("hidden");
  }
}

function approvalBadge(status) {
  const map = {
    APPROVED: ["badge-success", "Đã duyệt"],
    PENDING: ["badge-warn", "Chờ duyệt"],
    REJECTED: ["badge-danger", "Từ chối"],
  };
  const [cls, label] = map[status] || ["badge-neutral", status];
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function roleBadge(role) {
  const map = {
    ADMIN: ["badge-info", "Admin"],
    OWNER: ["badge-warn", "Chủ sân"],
    USER: ["badge-success", "Cầu thủ"],
  };
  const [cls, label] = map[role] || ["badge-neutral", role];
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function userStatusBadge(status) {
  return status === "ACTIVE"
    ? `<span class="badge badge-success">Hoạt động</span>`
    : `<span class="badge badge-danger">Tạm khóa</span>`;
}

function matchStatusBadge(status) {
  const map = {
    LOOKING_FOR_OPPONENT: ["badge-info", "Tìm đối thủ"],
    SCHEDULED: ["badge-success", "Đã lên lịch"],
    IN_PROGRESS: ["badge-warn", "Đang diễn ra"],
    COMPLETED: ["badge-neutral", "Hoàn thành"],
    CANCELLED: ["badge-danger", "Đã hủy"],
  };
  const [cls, label] = map[status] || ["badge-neutral", status];
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function bookingStatusBadge(status) {
  const map = {
    HOLD: ["badge-warn", "Giữ chỗ"],
    PENDING_CONFIRM: ["badge-warn", "Chờ XN"],
    CONFIRMED: ["badge-success", "Đã xác nhận"],
    CHECKED_IN: ["badge-info", "Đã check-in"],
    COMPLETED: ["badge-neutral", "Hoàn thành"],
    CANCELLED: ["badge-danger", "Đã hủy"],
    EXPIRED: ["badge-neutral", "Hết hạn"],
  };
  const [cls, label] = map[status] || ["badge-neutral", status];
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function sourceBadge(source) {
  const map = {
    ONLINE: ["badge-success", "Online"],
    WALK_IN: ["badge-warn", "Vãng lai"],
    OWNER_BLOCK: ["badge-neutral", "Khóa sân"],
  };
  const [cls, label] = map[source] || ["badge-neutral", source];
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function buildPageList(page, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set([1, totalPages, page - 1, page, page + 1]);
  const sorted = Array.from(pages)
    .filter((p) => p >= 1 && p <= totalPages)
    .sort((a, b) => a - b);
  const result = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) result.push("...");
    result.push(sorted[i]);
  }
  return result;
}

function renderPagination(pagination, onPageAttr) {
  const total = pagination?.total ?? 0;
  const page = pagination?.page ?? 1;
  const limit = pagination?.limit ?? 15;
  const totalPages = Math.max(1, pagination?.totalPages ?? 1);
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);
  const pageList = buildPageList(page, totalPages);

  return `
    <div class="pagination">
      <div class="pagination-info">
        <span>${total === 0 ? "Không có bản ghi nào" : `Hiển thị <strong>${start}–${end}</strong> / <strong>${total}</strong> bản ghi`}</span>
        <label class="pagination-size">
          <span>Hiển thị</span>
          <select data-page-size-target="${esc(onPageAttr)}">
            ${[10, 15, 20, 50]
              .map(
                (sz) =>
                  `<option value="${sz}" ${Number(limit) === sz ? "selected" : ""}>${sz}</option>`,
              )
              .join("")}
          </select>
          <span>/ trang</span>
        </label>
      </div>
      <div class="pagination-btns">
        <button class="btn btn-ghost btn-sm" ${page <= 1 ? "disabled" : ""} data-page-target="${esc(onPageAttr)}" data-page-num="${page - 1}">← Trước</button>
        ${pageList
          .map((item) =>
            item === "..."
              ? `<span class="pagination-ellipsis">…</span>`
              : `<button class="btn btn-sm ${item === page ? "btn-primary" : "btn-ghost"} pagination-num" ${item === page ? "aria-current=\"page\"" : ""} data-page-target="${esc(onPageAttr)}" data-page-num="${item}">${item}</button>`,
          )
          .join("")}
        <button class="btn btn-ghost btn-sm" ${page >= totalPages ? "disabled" : ""} data-page-target="${esc(onPageAttr)}" data-page-num="${page + 1}">Sau →</button>
      </div>
    </div>
  `;
}

async function navigate(page) {
  state.page = page;
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.page === page);
  });
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebar-overlay").classList.add("hidden");

  const meta = PAGE_META[page];
  document.getElementById("page-title").textContent = meta.title;
  document.getElementById("page-subtitle").textContent = meta.subtitle;

  const root = document.getElementById("page-content");
  root.innerHTML = `<div class="panel"><div class="empty-state">Đang tải dữ liệu...</div></div>`;

  try {
    if (page === "overview") await renderOverview(root);
    else if (page === "complexes") await renderComplexes(root);
    else if (page === "users") await renderUsers(root);
    else if (page === "matches") await renderMatches(root);
    else if (page === "bookings") await renderBookings(root);
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
  }
}

/* ==================== OVERVIEW ==================== */
async function renderOverview(root) {
  const data = await apiFetch("/admin/overview");
  const m = data.metrics;
  const totalAdmins =
    m.totalAdmins ?? Math.max(0, m.totalUsers - m.totalPlayers - m.totalOwners);
  updatePendingBadge(m.pendingComplexes);

  root.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Tổng người dùng</div>
        <div class="kpi-value">${m.totalUsers}</div>
        <div class="kpi-foot">${m.totalPlayers} cầu thủ · ${m.totalOwners} chủ sân · ${totalAdmins} admin · ${m.suspendedUsers} tạm khóa</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Cụm sân & Sân con</div>
        <div class="kpi-value">${m.totalComplexes}</div>
        <div class="kpi-foot">${m.approvedComplexes} đã duyệt · ${m.pendingComplexes} chờ duyệt · ${m.totalPitches} sân con</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Kèo bóng hoạt động</div>
        <div class="kpi-value accent">${m.activeMatches}</div>
        <div class="kpi-foot">Trên tổng số ${m.totalMatches} kèo</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Đơn đặt hôm nay</div>
        <div class="kpi-value">${m.todayBookings}</div>
        <div class="kpi-foot">Tổng ${m.totalBookings} đơn toàn hệ thống</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Doanh thu tháng này</div>
        <div class="kpi-value accent">${formatVnd(m.revenueThisMonth)}</div>
        <div class="kpi-foot">Đơn đã xác nhận / check-in / hoàn thành</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title">Cụm sân đang chờ duyệt (${m.pendingComplexes})</h3>
        <button class="btn btn-ghost btn-sm" id="goto-pending">Xem tất cả →</button>
      </div>
      ${
        data.pendingComplexList.length === 0
          ? `<div class="empty-state">Tuyệt vời! Không có cụm sân nào đang chờ duyệt.</div>`
          : `<div class="table-wrap"><table>
              <thead><tr><th>Cụm sân</th><th>Chủ sân</th><th>Quận</th><th>Giờ mở cửa</th><th>Thao tác</th></tr></thead>
              <tbody>
                ${data.pendingComplexList
                  .map(
                    (c) => `<tr>
                      <td><div class="cell-title">${esc(c.name)}</div><div class="cell-sub">${esc(c.address)}</div></td>
                      <td><div class="cell-title">${esc(c.owner.fullName)}</div><div class="cell-sub">${esc(c.owner.email)}</div></td>
                      <td>${esc(c.district)}</td>
                      <td>${esc(c.openTime)} – ${esc(c.closeTime)}</td>
                      <td class="actions-cell">
                        <div class="actions-group">
                          <button class="btn btn-primary btn-sm" data-approve-id="${esc(c.id)}" data-approval-status="APPROVED">Duyệt</button>
                          <button class="btn btn-danger btn-sm" data-approve-id="${esc(c.id)}" data-approval-status="REJECTED">Từ chối</button>
                        </div>
                      </td>
                    </tr>`,
                  )
                  .join("")}
              </tbody>
            </table></div>`
      }
    </div>

    <div class="two-col">
      <div class="panel">
        <div class="panel-header">
          <h3 class="panel-title">Đơn đặt sân gần đây</h3>
          <button class="btn btn-ghost btn-sm" id="goto-bookings">Xem hết</button>
        </div>
        <div class="table-wrap">
          <table style="min-width:460px">
            <thead><tr><th>Mã</th><th>Khách</th><th>Sân</th><th>Trạng thái</th></tr></thead>
            <tbody>
              ${
                data.recentBookings.length
                  ? data.recentBookings
                      .map(
                        (b) => `<tr>
                          <td><div class="cell-title">${esc(b.bookingCode)}</div><div class="cell-sub">${formatVnd(b.totalAmount)}</div></td>
                          <td>${esc(b.guestName || b.user.fullName)}</td>
                          <td><div class="cell-title">${esc(b.pitch.complex.name)}</div><div class="cell-sub">${esc(b.pitch.name)} · ${esc(formatVnDateTime(b.startAt))}</div></td>
                          <td>${bookingStatusBadge(b.status)}</td>
                        </tr>`,
                      )
                      .join("")
                  : `<tr><td colspan="4" class="empty-state">Chưa có đơn nào</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h3 class="panel-title">Kèo bóng mới nhất</h3>
          <button class="btn btn-ghost btn-sm" id="goto-matches">Xem hết</button>
        </div>
        <div class="table-wrap">
          <table style="min-width:460px">
            <thead><tr><th>Trận đấu</th><th>Địa điểm</th><th>Trạng thái</th></tr></thead>
            <tbody>
              ${
                data.recentMatches.length
                  ? data.recentMatches
                      .map(
                        (mItem) => `<tr>
                          <td><div class="cell-title">${esc(mItem.hostTeam.name)}</div><div class="cell-sub">${mItem.opponentTeam ? `vs ${esc(mItem.opponentTeam.name)}` : mItem.mode === "INTERNAL" ? "Nội bộ" : "Tìm đối thủ"}</div></td>
                          <td><div class="cell-title">${esc(mItem.booking.pitch.complex.name)}</div><div class="cell-sub">${esc(formatVnDateTime(mItem.booking.startAt))}</div></td>
                          <td>${matchStatusBadge(mItem.status)}</td>
                        </tr>`,
                      )
                      .join("")
                  : `<tr><td colspan="3" class="empty-state">Chưa có kèo nào</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  root.querySelector("#goto-pending").onclick = () => {
    state.filters.complexes.status = "PENDING";
    state.filters.complexes.page = 1;
    navigate("complexes");
  };
  root.querySelector("#goto-bookings").onclick = () => navigate("bookings");
  root.querySelector("#goto-matches").onclick = () => navigate("matches");
  bindApprovalButtons(root, () => renderOverview(root));
}

function bindApprovalButtons(container, onDone) {
  container.querySelectorAll("[data-approve-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.approveId;
      const status = btn.dataset.approvalStatus;
      btn.disabled = true;
      try {
        await apiFetch(`/admin/complexes/${id}/approval`, {
          method: "PATCH",
          body: JSON.stringify({ approvalStatus: status }),
        });
        showToast(
          status === "APPROVED"
            ? "Đã duyệt cụm sân!"
            : status === "REJECTED"
              ? "Đã từ chối cụm sân."
              : "Đã chuyển về chờ duyệt.",
        );
        await onDone();
        void refreshPendingBadge();
      } catch (err) {
        showToast(err.message, "error");
        btn.disabled = false;
      }
    });
  });
}

/* ==================== COMPLEXES ==================== */
async function renderComplexes(root) {
  const f = state.filters.complexes;
  const qs = new URLSearchParams({
    page: String(f.page),
    limit: String(f.limit || 15),
    ...(f.status ? { status: f.status } : {}),
    ...(f.district ? { district: f.district } : {}),
    ...(f.ownerId ? { ownerId: f.ownerId } : {}),
    ...(f.search ? { search: f.search } : {}),
  });
  const [data, ownersRes] = await Promise.all([
    apiFetch(`/admin/complexes?${qs}`),
    apiFetch("/admin/users?role=OWNER&limit=100"),
  ]);
  const ownerOptions = ownersRes.items || [];

  root.innerHTML = `
    <div class="toolbar">
      <input type="search" id="cx-search" placeholder="Tìm tên cụm sân, địa chỉ, chủ sân..." value="${esc(f.search)}" />
      <select id="cx-owner">
        <option value="">Tất cả chủ sân</option>
        ${ownerOptions
          .map(
            (o) =>
              `<option value="${esc(o.id)}" ${f.ownerId === o.id ? "selected" : ""}>${esc(o.fullName)}</option>`,
          )
          .join("")}
      </select>
      <select id="cx-status">
        <option value="">Tất cả trạng thái</option>
        <option value="PENDING" ${f.status === "PENDING" ? "selected" : ""}>Chờ duyệt</option>
        <option value="APPROVED" ${f.status === "APPROVED" ? "selected" : ""}>Đã duyệt</option>
        <option value="REJECTED" ${f.status === "REJECTED" ? "selected" : ""}>Từ chối</option>
      </select>
      <select id="cx-district">
        <option value="">Tất cả quận</option>
        ${["Gò Vấp", "Bình Thạnh", "Thủ Đức", "Quận 1", "Quận 3", "Quận 7", "Tân Bình", "Phú Nhuận"]
          .map(
            (d) =>
              `<option value="${esc(d)}" ${f.district === d ? "selected" : ""}>${esc(d)}</option>`,
          )
          .join("")}
      </select>
      <button class="btn btn-ghost btn-sm" id="cx-filter-btn">Lọc</button>
      <button class="btn btn-primary btn-sm" id="cx-create-btn">＋ Thêm cụm sân</button>
    </div>

    <div class="panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Cụm sân</th>
              <th>Chủ sân</th>
              <th>Giờ hoạt động</th>
              <th>Sân con</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            ${
              data.items.length
                ? data.items
                    .map((c) => {
                      const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.lat},${c.lng}`)}`;
                      const activeCount = c.pitches.filter((p) => p.isActive).length;
                      return `<tr>
                        <td>
                          <div class="cell-title">${esc(c.name)}</div>
                          <div class="cell-sub">${esc(c.address)} · ${esc(c.district)} · <a class="link-btn" href="${esc(mapUrl)}" target="_blank" rel="noreferrer">Maps ↗</a></div>
                        </td>
                        <td>
                          <div class="cell-title">${esc(c.owner.fullName)}</div>
                          <div class="cell-sub">${esc(c.owner.email)}</div>
                        </td>
                        <td><strong>${esc(c.openTime)} – ${esc(c.closeTime)}</strong></td>
                        <td>${activeCount}/${c.pitches.length} mở</td>
                        <td>${approvalBadge(c.approvalStatus)}</td>
                        <td class="actions-cell">
                          <div class="actions-group">
                            ${c.approvalStatus === "PENDING" ? `<button class="btn btn-primary btn-sm" data-approve-id="${esc(c.id)}" data-approval-status="APPROVED">Duyệt</button><button class="btn btn-danger btn-sm" data-approve-id="${esc(c.id)}" data-approval-status="REJECTED">Từ chối</button>` : ""}
                            ${c.approvalStatus === "REJECTED" ? `<button class="btn btn-primary btn-sm" data-approve-id="${esc(c.id)}" data-approval-status="APPROVED">Duyệt</button>` : ""}
                            <button class="btn btn-ghost btn-sm" data-edit-complex="${esc(c.id)}">Sửa</button>
                            <button class="btn btn-ghost btn-sm" data-view-pitches="${esc(c.id)}">Sân (${c.pitches.length})</button>
                            ${c.approvalStatus !== "PENDING" ? `<button class="btn btn-danger btn-sm" data-delete-complex="${esc(c.id)}">Xóa</button>` : ""}
                          </div>
                        </td>
                      </tr>`;
                    })
                    .join("")
                : `<tr><td colspan="6" class="empty-state">Không tìm thấy cụm sân phù hợp.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPagination(data.pagination, "complexes")}
    </div>
  `;

  const applyFilter = () => {
    f.search = root.querySelector("#cx-search").value.trim();
    f.ownerId = root.querySelector("#cx-owner").value;
    f.status = root.querySelector("#cx-status").value;
    f.district = root.querySelector("#cx-district").value;
    f.page = 1;
    renderComplexes(root);
  };
  root.querySelector("#cx-filter-btn").onclick = applyFilter;
  root.querySelector("#cx-search").onkeydown = (e) => {
    if (e.key === "Enter") applyFilter();
  };
  root.querySelector("#cx-owner").onchange = applyFilter;
  root.querySelector("#cx-status").onchange = applyFilter;
  root.querySelector("#cx-district").onchange = applyFilter;
  root.querySelector("#cx-create-btn").onclick = () =>
    openCreateComplexModal(() => renderComplexes(root));

  bindPagination(root);
  bindApprovalButtons(root, () => renderComplexes(root));

  root.querySelectorAll("[data-delete-complex]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = data.items.find((x) => x.id === btn.dataset.deleteComplex);
      if (!c) return;
      openModal(
        "Xác nhận xóa cụm sân",
        `<div class="form-stack">
          <div class="alert alert-error">
            Bạn có chắc muốn xóa vĩnh viễn cụm sân <strong>${esc(c.name)}</strong> (${esc(c.district)})?
            Toàn bộ ${c.pitches.length} sân con, liên kết sân ghép và bảng giá thuộc cụm sân này sẽ bị xóa.
          </div>
          <div class="cell-sub">Địa chỉ: ${esc(c.address)} · Chủ sân: ${esc(c.owner.fullName)}</div>
          <div id="delete-complex-err" class="alert alert-error hidden"></div>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" id="m-cancel">Hủy</button>
            <button type="button" class="btn btn-danger" id="m-confirm-delete">Xác nhận xóa</button>
          </div>
        </div>`,
      );
      document.getElementById("m-cancel").onclick = closeModal;
      document.getElementById("m-confirm-delete").onclick = async () => {
        const confirmBtn = document.getElementById("m-confirm-delete");
        const errBox = document.getElementById("delete-complex-err");
        confirmBtn.disabled = true;
        confirmBtn.textContent = "Đang xóa...";
        errBox.classList.add("hidden");
        try {
          await apiFetch(`/admin/complexes/${c.id}`, { method: "DELETE" });
          showToast(`Đã xóa cụm sân "${c.name}".`);
          closeModal();
          void refreshPendingBadge();
          await renderComplexes(root);
        } catch (err) {
          errBox.textContent = err.message;
          errBox.classList.remove("hidden");
          confirmBtn.disabled = false;
          confirmBtn.textContent = "Xác nhận xóa";
        }
      };
    });
  });

  root.querySelectorAll("[data-edit-complex]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = data.items.find((x) => x.id === btn.dataset.editComplex);
      if (!c) return;
      const editOwners = ownerOptions.some((o) => o.id === c.ownerId)
        ? ownerOptions
        : [{ id: c.ownerId, fullName: c.owner.fullName, role: "OWNER", email: c.owner.email }, ...ownerOptions];
      openModal(
        `Sửa cụm sân · ${c.name}`,
        `<form id="edit-complex-form" class="form-stack">
          <div class="form-grid">
            <label class="field"><span>Tên cụm sân</span><input name="name" value="${esc(c.name)}" required /></label>
            <label class="field"><span>Chủ sân quản lý *</span>
              <select name="ownerId" required>
                ${editOwners
                  .map(
                    (o) =>
                      `<option value="${esc(o.id)}" ${o.id === c.ownerId ? "selected" : ""}>${esc(o.fullName)} · ${esc(o.email)}</option>`,
                  )
                  .join("")}
              </select>
            </label>
          </div>
          <label class="field"><span>Địa chỉ</span><input name="address" value="${esc(c.address)}" required /></label>
          <div class="form-grid">
            <label class="field"><span>Quận / Huyện</span><input name="district" value="${esc(c.district)}" required /></label>
            <label class="field"><span>Mô tả ngắn</span><input name="description" value="${esc(c.description || "")}" /></label>
          </div>
          <div class="form-grid">
            <label class="field"><span>Giờ mở cửa (HH:mm)</span><input name="openTime" value="${esc(c.openTime)}" required /></label>
            <label class="field"><span>Giờ đóng cửa (HH:mm / 24:00)</span><input name="closeTime" value="${esc(c.closeTime)}" required /></label>
          </div>
          <label class="field"><span>Link Google Maps (tùy chọn — dán link mới nếu muốn đổi vị trí)</span><input name="googleMapsUrl" value="" placeholder="Hiện tại: ${esc(c.lat)}, ${esc(c.lng)} — hỗ trợ maps.app.goo.gl" /></label>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" id="m-cancel">Hủy</button>
            <button type="submit" class="btn btn-primary">Lưu thay đổi</button>
          </div>
        </form>`,
      );
      document.getElementById("m-cancel").onclick = closeModal;
      document.getElementById("edit-complex-form").onsubmit = async (e) => {
        e.preventDefault();
        const submitBtn = e.target.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.textContent = "Đang lưu...";
        const fd = new FormData(e.target);
        try {
          await apiFetch(`/admin/complexes/${c.id}`, {
            method: "PATCH",
            body: JSON.stringify({
              ownerId: String(fd.get("ownerId")).trim(),
              name: String(fd.get("name")).trim(),
              address: String(fd.get("address")).trim(),
              district: String(fd.get("district")).trim(),
              description: String(fd.get("description")).trim() || null,
              openTime: String(fd.get("openTime")).trim(),
              closeTime: String(fd.get("closeTime")).trim(),
              ...(String(fd.get("googleMapsUrl") || "").trim()
                ? { googleMapsUrl: String(fd.get("googleMapsUrl")).trim() }
                : {}),
            }),
          });
          showToast("Đã cập nhật cụm sân!");
          closeModal();
          await renderComplexes(root);
        } catch (err) {
          showToast(err.message, "error");
          submitBtn.disabled = false;
          submitBtn.textContent = "Lưu thay đổi";
        }
      };
    });
  });

  root.querySelectorAll("[data-view-pitches]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = data.items.find((x) => x.id === btn.dataset.viewPitches);
      if (!c) return;
      openManagePitchesModal(c, () => renderComplexes(root));
    });
  });
}

const SURFACE_OPTIONS = [
  { value: "ARTIFICIAL_TURF", label: "Cỏ nhân tạo" },
  { value: "FUTSAL", label: "Futsal" },
  { value: "NATURAL_GRASS", label: "Cỏ tự nhiên" },
];
const SURFACE_LABEL = {
  ARTIFICIAL_TURF: "Cỏ nhân tạo",
  FUTSAL: "Futsal",
  NATURAL_GRASS: "Cỏ tự nhiên",
};
const DISTRICTS_LIST = [
  "Gò Vấp",
  "Bình Thạnh",
  "Thủ Đức",
  "Quận 1",
  "Quận 3",
  "Quận 7",
  "Tân Bình",
  "Phú Nhuận",
];

function defaultPriceForType(type) {
  if (type === 7) return 450000;
  if (type === 11) return 800000;
  return 250000;
}

async function openCreateComplexModal(onCreated) {
  let ownerOptions = [];
  try {
    const ownersRes = await apiFetch("/admin/users?role=OWNER&limit=100");
    ownerOptions = ownersRes.items || [];
  } catch (err) {
    showToast(err.message, "error");
    return;
  }

  let nextUid = 1;
  let draftPitches = [
    { uid: nextUid++, name: "Sân 5A", pitchType: 5, surface: "ARTIFICIAL_TURF", pricePerHour: 250000, childUids: [] },
    { uid: nextUid++, name: "Sân 5B", pitchType: 5, surface: "ARTIFICIAL_TURF", pricePerHour: 250000, childUids: [] },
    { uid: nextUid++, name: "Sân 7A", pitchType: 7, surface: "ARTIFICIAL_TURF", pricePerHour: 450000, childUids: [1, 2] },
  ];

  openModal(
    "Thêm cụm sân & cấu hình sân con",
    `<form id="create-complex-form" class="form-stack">
      ${
        ownerOptions.length === 0
          ? `<div class="alert alert-error">Chưa có tài khoản Chủ sân (OWNER) nào trong hệ thống. Hãy tạo tài khoản Chủ sân ở mục <strong>User</strong> trước khi thêm cụm sân.</div>`
          : ""
      }
      <div class="form-grid">
        <label class="field"><span>Tên cụm sân *</span><input name="name" required placeholder="VD: Sân Bóng MatchMax Arena" /></label>
        <label class="field"><span>Chủ sân quản lý *</span>
          <select name="ownerId" required ${ownerOptions.length === 0 ? "disabled" : ""}>
            ${ownerOptions
              .map(
                (o) =>
                  `<option value="${esc(o.id)}">${esc(o.fullName)} · ${esc(o.email)}</option>`,
              )
              .join("")}
          </select>
        </label>
      </div>
      <label class="field"><span>Địa chỉ *</span><input name="address" required placeholder="Số nhà, đường, phường..." /></label>
      <div class="form-grid">
        <label class="field"><span>Quận / Huyện *</span>
          <select name="district">
            ${DISTRICTS_LIST.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join("")}
          </select>
        </label>
        <label class="field"><span>Trạng thái duyệt</span>
          <select name="approvalStatus">
            <option value="APPROVED">Đã duyệt (mở ngay)</option>
            <option value="PENDING">Chờ duyệt</option>
          </select>
        </label>
      </div>
      <div class="form-grid">
        <label class="field"><span>Giờ mở cửa (HH:mm)</span><input name="openTime" value="06:00" required /></label>
        <label class="field"><span>Giờ đóng cửa (HH:mm / 24:00)</span><input name="closeTime" value="23:00" required /></label>
      </div>
      <label class="field"><span>Link Google Maps (tùy chọn — hỗ trợ maps.app.goo.gl)</span><input name="googleMapsUrl" placeholder="Dán link chia sẻ từ Google Maps..." /></label>
      <label class="field"><span>Mô tả</span><input name="description" placeholder="Cỏ nhân tạo, đèn LED, bãi giữ xe..." /></label>

      <div class="modal-section">
        <div class="modal-section-head">
          <h4 class="modal-section-title">Cấu hình danh sách sân con (<span id="draft-count">${draftPitches.length}</span> sân)</h4>
          <div class="preset-row">
            <button type="button" class="btn btn-ghost btn-sm" id="preset-2517">2 sân 5 + 1 sân 7 ghép</button>
            <button type="button" class="btn btn-ghost btn-sm" id="add-draft-5">+ Sân 5</button>
            <button type="button" class="btn btn-ghost btn-sm" id="add-draft-7">+ Sân 7</button>
            <button type="button" class="btn btn-ghost btn-sm" id="add-draft-11">+ Sân 11</button>
          </div>
        </div>
        <div class="cell-sub">Với sân 7 hoặc sân 11, chọn các sân nhỏ hơn cấu thành nên sân đó (đặt sân lớn sẽ tự khóa sân nhỏ và ngược lại).</div>
        <div id="pitch-draft-list" class="pitch-draft-list"></div>
      </div>

      <div id="create-complex-err" class="alert alert-error hidden"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="m-cancel">Hủy</button>
        <button type="submit" class="btn btn-primary" id="m-submit" ${ownerOptions.length === 0 ? "disabled" : ""}>Tạo cụm sân</button>
      </div>
    </form>`,
  );

  const listEl = document.getElementById("pitch-draft-list");
  const countEl = document.getElementById("draft-count");

  function nextPitchName(type) {
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const sameTypeCount = draftPitches.filter((p) => p.pitchType === type).length;
    const suffix = letters[sameTypeCount] || String(sameTypeCount + 1);
    return `Sân ${type}${suffix}`;
  }

  function renderDraftPitches() {
    countEl.textContent = String(draftPitches.length);
    if (draftPitches.length === 0) {
      listEl.innerHTML = `<div class="cell-sub">Chưa có sân con nào. Nhấn các nút ở trên để thêm sân.</div>`;
      return;
    }

    listEl.innerHTML = draftPitches
      .map((p) => {
        const eligibleChildren = draftPitches.filter(
          (c) => c.uid !== p.uid && c.pitchType < p.pitchType,
        );
        return `<div class="pitch-draft-card" data-uid="${p.uid}">
          <div class="pitch-draft-row">
            <label class="field"><span>Tên sân</span><input type="text" data-field="name" value="${esc(p.name)}" required /></label>
            <label class="field"><span>Loại sân</span>
              <select data-field="pitchType">
                <option value="5" ${p.pitchType === 5 ? "selected" : ""}>Sân 5</option>
                <option value="7" ${p.pitchType === 7 ? "selected" : ""}>Sân 7</option>
                <option value="11" ${p.pitchType === 11 ? "selected" : ""}>Sân 11</option>
              </select>
            </label>
            <label class="field"><span>Mặt sân</span>
              <select data-field="surface">
                ${SURFACE_OPTIONS.map((s) => `<option value="${s.value}" ${p.surface === s.value ? "selected" : ""}>${esc(s.label)}</option>`).join("")}
              </select>
            </label>
            <label class="field"><span>Giá/giờ (VNĐ)</span><input type="number" min="0" step="10000" data-field="pricePerHour" value="${p.pricePerHour}" /></label>
            <button type="button" class="btn btn-danger btn-sm" data-remove-draft="${p.uid}">Xóa</button>
          </div>
          ${
            p.pitchType > 5
              ? `<div class="link-picker">
                  <span class="link-picker-label">Cấu thành từ:</span>
                  ${
                    eligibleChildren.length === 0
                      ? `<span>Thêm sân nhỏ hơn (loại &lt; ${p.pitchType}) để chọn liên kết.</span>`
                      : eligibleChildren
                          .map((c) => {
                            const checked = p.childUids.includes(c.uid);
                            return `<label class="link-check">
                              <input type="checkbox" data-child-uid="${c.uid}" ${checked ? "checked" : ""} />
                              <span>${esc(c.name)} (${c.pitchType})</span>
                            </label>`;
                          })
                          .join("")
                  }
                </div>`
              : ""
          }
        </div>`;
      })
      .join("");

    listEl.querySelectorAll(".pitch-draft-card").forEach((card) => {
      const uid = Number(card.dataset.uid);
      const item = draftPitches.find((x) => x.uid === uid);
      if (!item) return;

      card.querySelector('[data-field="name"]').oninput = (e) => {
        item.name = e.target.value;
        // cập nhật nhãn checkbox ở các sân lớn hơn mà không làm mất focus input
        listEl.querySelectorAll(`input[data-child-uid="${uid}"]`).forEach((cb) => {
          const span = cb.parentElement?.querySelector("span");
          if (span) span.textContent = `${item.name} (${item.pitchType})`;
        });
      };
      card.querySelector('[data-field="pitchType"]').onchange = (e) => {
        const nextType = Number(e.target.value);
        item.pitchType = nextType;
        item.pricePerHour = defaultPriceForType(nextType);
        item.childUids = item.childUids.filter((cid) => {
          const child = draftPitches.find((x) => x.uid === cid);
          return child && child.pitchType < nextType;
        });
        draftPitches.forEach((other) => {
          if (other.pitchType <= nextType) {
            other.childUids = other.childUids.filter((cid) => cid !== uid);
          }
        });
        renderDraftPitches();
      };
      card.querySelector('[data-field="surface"]').onchange = (e) => {
        item.surface = e.target.value;
      };
      card.querySelector('[data-field="pricePerHour"]').oninput = (e) => {
        item.pricePerHour = Number(e.target.value) || 0;
      };
      card.querySelectorAll("input[data-child-uid]").forEach((cb) => {
        cb.onchange = () => {
          const childUid = Number(cb.dataset.childUid);
          const collectDescendants = (rootUid, visited = new Set()) => {
            const node = draftPitches.find((x) => x.uid === rootUid);
            if (!node) return visited;
            for (const subUid of node.childUids || []) {
              if (!visited.has(subUid)) {
                visited.add(subUid);
                collectDescendants(subUid, visited);
              }
            }
            return visited;
          };

          if (cb.checked) {
            const toAdd = [childUid, ...collectDescendants(childUid)];
            for (const targetUid of toAdd) {
              if (targetUid !== item.uid && !item.childUids.includes(targetUid)) {
                item.childUids.push(targetUid);
              }
            }
            // Nếu đã chọn đủ tất cả sân thành phần của 1 sân cha (nhỏ hơn sân hiện tại) -> tự chọn luôn sân cha đó
            let changed = true;
            while (changed) {
              changed = false;
              for (const candidate of draftPitches) {
                if (
                  candidate.uid === item.uid ||
                  candidate.pitchType >= item.pitchType ||
                  item.childUids.includes(candidate.uid) ||
                  !(candidate.childUids && candidate.childUids.length > 0)
                ) {
                  continue;
                }
                const allIncluded = candidate.childUids.every((subUid) =>
                  item.childUids.includes(subUid),
                );
                if (allIncluded) {
                  item.childUids.push(candidate.uid);
                  changed = true;
                }
              }
            }
          } else {
            const toRemove = new Set([childUid, ...collectDescendants(childUid)]);
            item.childUids = item.childUids.filter((cid) => {
              if (toRemove.has(cid)) return false;
              // Nếu bỏ chọn 1 sân con (vd 5A) thì tự bỏ luôn sân trung gian (vd 7A) chứa sân đó
              for (const subUid of collectDescendants(cid)) {
                if (toRemove.has(subUid)) return false;
              }
              return true;
            });
          }
          renderDraftPitches();
        };
      });
      card.querySelector("[data-remove-draft]").onclick = () => {
        draftPitches = draftPitches.filter((x) => x.uid !== uid);
        draftPitches.forEach((other) => {
          other.childUids = other.childUids.filter((cid) => cid !== uid);
        });
        renderDraftPitches();
      };
    });
  }

  document.getElementById("preset-2517").onclick = () => {
    const id1 = nextUid++;
    const id2 = nextUid++;
    const id3 = nextUid++;
    draftPitches = [
      { uid: id1, name: "Sân 5A", pitchType: 5, surface: "ARTIFICIAL_TURF", pricePerHour: 250000, childUids: [] },
      { uid: id2, name: "Sân 5B", pitchType: 5, surface: "ARTIFICIAL_TURF", pricePerHour: 250000, childUids: [] },
      { uid: id3, name: "Sân 7A", pitchType: 7, surface: "ARTIFICIAL_TURF", pricePerHour: 450000, childUids: [id1, id2] },
    ];
    renderDraftPitches();
  };
  document.getElementById("add-draft-5").onclick = () => {
    draftPitches.push({ uid: nextUid++, name: nextPitchName(5), pitchType: 5, surface: "ARTIFICIAL_TURF", pricePerHour: 250000, childUids: [] });
    renderDraftPitches();
  };
  document.getElementById("add-draft-7").onclick = () => {
    draftPitches.push({ uid: nextUid++, name: nextPitchName(7), pitchType: 7, surface: "ARTIFICIAL_TURF", pricePerHour: 450000, childUids: [] });
    renderDraftPitches();
  };
  document.getElementById("add-draft-11").onclick = () => {
    draftPitches.push({ uid: nextUid++, name: nextPitchName(11), pitchType: 11, surface: "ARTIFICIAL_TURF", pricePerHour: 800000, childUids: [] });
    renderDraftPitches();
  };

  renderDraftPitches();
  document.getElementById("m-cancel").onclick = closeModal;

  document.getElementById("create-complex-form").onsubmit = async (e) => {
    e.preventDefault();
    const errBox = document.getElementById("create-complex-err");
    const submitBtn = document.getElementById("m-submit");
    errBox.classList.add("hidden");
    submitBtn.disabled = true;
    submitBtn.textContent = "Đang tạo...";

    const fd = new FormData(e.target);
    const byUid = new Map(draftPitches.map((p) => [p.uid, p]));
    const payload = {
      ownerId: String(fd.get("ownerId")),
      name: String(fd.get("name")).trim(),
      address: String(fd.get("address")).trim(),
      district: String(fd.get("district")).trim(),
      city: "TP. Hồ Chí Minh",
      description: String(fd.get("description") || "").trim() || undefined,
      openTime: String(fd.get("openTime")).trim(),
      closeTime: String(fd.get("closeTime")).trim(),
      ...(String(fd.get("googleMapsUrl") || "").trim()
        ? { googleMapsUrl: String(fd.get("googleMapsUrl")).trim() }
        : {}),
      approvalStatus: String(fd.get("approvalStatus")),
      amenities: [],
      pitches: draftPitches.map((p) => ({
        name: p.name.trim(),
        pitchType: p.pitchType,
        surface: p.surface,
        isActive: true,
        pricePerHour: Math.max(0, Math.round(Number(p.pricePerHour) || 0)),
        childNames: p.childUids
          .map((cid) => byUid.get(cid)?.name?.trim())
          .filter(Boolean),
      })),
    };

    try {
      await apiFetch("/admin/complexes", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      showToast(`Đã tạo cụm sân "${payload.name}" (${payload.pitches.length} sân)!`);
      closeModal();
      void refreshPendingBadge();
      await onCreated();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove("hidden");
      submitBtn.disabled = false;
      submitBtn.textContent = "Tạo cụm sân";
    }
  };
}

const DAY_ITEMS = [
  { v: 1, l: "T2" },
  { v: 2, l: "T3" },
  { v: 3, l: "T4" },
  { v: 4, l: "T5" },
  { v: 5, l: "T6" },
  { v: 6, l: "T7" },
  { v: 0, l: "CN" },
];

function formatDaysLabel(days) {
  const uniq = Array.from(new Set(days || [])).sort((a, b) => a - b);
  if (uniq.length === 7) return "Cả tuần";
  const map = { 0: "CN", 1: "T2", 2: "T3", 3: "T4", 4: "T5", 5: "T6", 6: "T7" };
  return uniq.map((d) => map[d]).join(", ");
}

function openManagePitchesModal(complex, onUpdated) {
  const renderBody = (c) => {
    const pitchRows =
      c.pitches.length === 0
        ? `<div class="empty-state">Cụm sân này chưa có sân con nào.</div>`
        : c.pitches
            .map((p) => {
              const children = (p.childLinks || []).map((l) => l.childPitch);
              const parents = (p.parentLinks || []).map((l) => l.parentPitch);
              const rules = p.pricingRules || [];
              return `<div class="pitch-item" style="align-items:flex-start">
                <div style="flex:1;min-width:0">
                  <div class="cell-title">${esc(p.name)} · Sân ${p.pitchType} ${p.isActive ? "" : `<span class="badge badge-danger">Tạm ngưng</span>`}</div>
                  <div class="cell-sub">${esc(SURFACE_LABEL[p.surface] || p.surface)} · ${rules.length} khung giá · ${p._count.bookings} đơn</div>
                  ${
                    rules.length
                      ? `<div class="pricing-preview-list">
                          ${rules
                            .map(
                              (r) =>
                                `<div>• ${esc(formatDaysLabel(r.dayOfWeek))} · ${esc(r.startTime)}–${esc(r.endTime)}: <span class="pricing-preview-price">${formatVnd(r.pricePerHour)}/giờ</span>${r.label ? ` (${esc(r.label)})` : ""}</div>`,
                            )
                            .join("")}
                        </div>`
                      : `<div class="cell-sub" style="color:#b45309;font-weight:700">Chưa cấu hình bảng giá</div>`
                  }
                  ${children.length ? `<div class="pitch-link-text">Gộp từ: ${children.map((ch) => esc(ch.name)).join(", ")}</div>` : ""}
                  ${parents.length ? `<div class="pitch-link-text">Thuộc sân lớn: ${parents.map((pr) => esc(pr.name)).join(", ")}</div>` : ""}
                </div>
                <div class="actions-cell">
                  <button class="btn btn-primary btn-sm" data-pricing-pitch="${esc(p.id)}">Bảng giá</button>
                  ${p.pitchType > 5 ? `<button class="btn btn-ghost btn-sm" data-link-pitch="${esc(p.id)}">Sân ghép</button>` : ""}
                  <button class="btn btn-sm ${p.isActive ? "btn-danger" : "btn-ghost"}" data-toggle-pitch="${esc(p.id)}" data-next-active="${!p.isActive}">
                    ${p.isActive ? "Tạm ngưng" : "Mở lại"}
                  </button>
                  <button class="btn btn-danger btn-sm" data-delete-pitch="${esc(p.id)}" data-pitch-name="${esc(p.name)}">Xóa</button>
                </div>
              </div>`;
            })
            .join("");

    return `
      <div>${pitchRows}</div>
      <div id="link-editor-slot"></div>
      <form id="add-pitch-form" class="add-pitch-box form-stack">
        <h4 class="modal-section-title">＋ Thêm sân mới vào ${esc(c.name)}</h4>
        <div class="form-grid">
          <label class="field"><span>Tên sân *</span><input name="name" required placeholder="VD: Sân 5C, Sân 7B" /></label>
          <label class="field"><span>Loại sân</span>
            <select name="pitchType">
              <option value="5">Sân 5</option>
              <option value="7">Sân 7</option>
              <option value="11">Sân 11</option>
            </select>
          </label>
          <label class="field"><span>Mặt sân</span>
            <select name="surface">
              ${SURFACE_OPTIONS.map((s) => `<option value="${s.value}">${esc(s.label)}</option>`).join("")}
            </select>
          </label>
          <label class="field"><span>Giá mặc định/giờ (VNĐ)</span><input name="pricePerHour" type="number" min="0" step="10000" value="250000" /></label>
        </div>
        <div class="modal-actions">
          <button type="submit" class="btn btn-primary btn-sm">Thêm sân</button>
        </div>
      </form>
    `;
  };

  openModal(`Danh sách & cấu hình sân · ${complex.name}`, renderBody(complex));

  async function refreshModal() {
    const qs = new URLSearchParams({
      search: complex.name,
      limit: "100",
      ...(complex.ownerId ? { ownerId: complex.ownerId } : {}),
    });
    const res = await apiFetch(`/admin/complexes?${qs}`);
    const fresh = (res.items || []).find((x) => x.id === complex.id);
    if (fresh) {
      openManagePitchesModal(fresh, onUpdated);
    } else {
      closeModal();
    }
    await onUpdated();
  }

  document.querySelectorAll("[data-toggle-pitch]").forEach((tb) => {
    tb.addEventListener("click", async () => {
      const pitchId = tb.dataset.togglePitch;
      const isActive = tb.dataset.nextActive === "true";
      try {
        await apiFetch(`/admin/pitches/${pitchId}`, {
          method: "PATCH",
          body: JSON.stringify({ isActive }),
        });
        showToast(isActive ? "Đã mở lại sân." : "Đã tạm ngưng sân.");
        await refreshModal();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  document.querySelectorAll("[data-delete-pitch]").forEach((db) => {
    db.addEventListener("click", async () => {
      const pitchId = db.dataset.deletePitch;
      const pitchName = db.dataset.pitchName;
      if (!confirm(`Xác nhận xóa sân "${pitchName}"?`)) return;
      try {
        await apiFetch(`/admin/pitches/${pitchId}`, { method: "DELETE" });
        showToast(`Đã xóa sân "${pitchName}".`);
        await refreshModal();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  document.querySelectorAll("[data-pricing-pitch]").forEach((pb) => {
    pb.addEventListener("click", () => {
      const targetPitch = complex.pitches.find(
        (p) => p.id === pb.dataset.pricingPitch,
      );
      if (!targetPitch) return;
      openPricingEditor(complex, targetPitch, refreshModal);
    });
  });

  document.querySelectorAll("[data-link-pitch]").forEach((lb) => {
    lb.addEventListener("click", () => {
      const parent = complex.pitches.find((p) => p.id === lb.dataset.linkPitch);
      if (!parent) return;
      const currentIds = new Set(
        (parent.childLinks || []).map((l) => l.childPitch.id),
      );
      const eligible = complex.pitches.filter(
        (p) => p.id !== parent.id && p.pitchType < parent.pitchType,
      );
      const slot = document.getElementById("link-editor-slot");
      slot.innerHTML = `<div class="pitch-draft-card" style="margin-top:10px">
        <h4 class="modal-section-title">Cấu thành của ${esc(parent.name)} (Sân ${parent.pitchType})</h4>
        ${
          eligible.length === 0
            ? `<div class="cell-sub">Cụm sân chưa có sân nhỏ hơn (loại &lt; ${parent.pitchType}).</div>`
            : `<div class="link-picker">
                ${eligible
                  .map(
                    (ch) => `<label class="link-check">
                      <input type="checkbox" data-edit-child="${esc(ch.id)}" ${currentIds.has(ch.id) ? "checked" : ""} />
                      <span>${esc(ch.name)} (Sân ${ch.pitchType})</span>
                    </label>`,
                  )
                  .join("")}
              </div>`
        }
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost btn-sm" id="cancel-links">Đóng</button>
          <button type="button" class="btn btn-primary btn-sm" id="save-links">Lưu sân ghép</button>
        </div>
      </div>`;
      document.getElementById("cancel-links").onclick = () => {
        slot.innerHTML = "";
      };
      const collectPitchDescendants = (rootId, visited = new Set()) => {
        const node = complex.pitches.find((p) => p.id === rootId);
        if (!node) return visited;
        for (const link of node.childLinks || []) {
          const subId = link.childPitch?.id;
          if (subId && !visited.has(subId)) {
            visited.add(subId);
            collectPitchDescendants(subId, visited);
          }
        }
        return visited;
      };
      slot.querySelectorAll("input[data-edit-child]").forEach((cb) => {
        cb.onchange = () => {
          const childId = cb.dataset.editChild;
          if (cb.checked) {
            const descendants = collectPitchDescendants(childId);
            for (const subId of descendants) {
              const subCb = slot.querySelector(
                `input[data-edit-child="${subId}"]`,
              );
              if (subCb) subCb.checked = true;
            }
            // Nếu đã chọn đủ tất cả sân thành phần của 1 sân cha (nhỏ hơn sân hiện tại) -> tự chọn luôn sân cha đó
            let changed = true;
            while (changed) {
              changed = false;
              for (const candidate of eligible) {
                const candCb = slot.querySelector(
                  `input[data-edit-child="${candidate.id}"]`,
                );
                if (!candCb || candCb.checked) continue;
                const directChildIds = (candidate.childLinks || [])
                  .map((link) => link.childPitch?.id)
                  .filter(Boolean);
                if (directChildIds.length === 0) continue;
                const allIncluded = directChildIds.every((subId) => {
                  const subCb = slot.querySelector(
                    `input[data-edit-child="${subId}"]`,
                  );
                  return Boolean(subCb && subCb.checked);
                });
                if (allIncluded) {
                  candCb.checked = true;
                  changed = true;
                }
              }
            }
          } else {
            const toRemove = new Set([
              childId,
              ...collectPitchDescendants(childId),
            ]);
            for (const remId of toRemove) {
              const remCb = slot.querySelector(
                `input[data-edit-child="${remId}"]`,
              );
              if (remCb) remCb.checked = false;
            }
            // Bỏ chọn 1 sân con -> tự bỏ chọn luôn các sân trung gian chứa sân đó
            slot
              .querySelectorAll("input[data-edit-child]:checked")
              .forEach((checkedCb) => {
                const otherId = checkedCb.dataset.editChild;
                for (const subId of collectPitchDescendants(otherId)) {
                  if (toRemove.has(subId)) {
                    checkedCb.checked = false;
                    break;
                  }
                }
              });
          }
        };
      });
      document.getElementById("save-links").onclick = async () => {
        const childPitchIds = Array.from(
          slot.querySelectorAll("input[data-edit-child]:checked"),
        ).map((el) => el.dataset.editChild);
        try {
          await apiFetch(`/admin/pitches/${parent.id}/links`, {
            method: "PUT",
            body: JSON.stringify({ childPitchIds }),
          });
          showToast(`Đã cập nhật sân ghép cho ${parent.name}!`);
          await refreshModal();
        } catch (err) {
          showToast(err.message, "error");
        }
      };
    });
  });

  document.getElementById("add-pitch-form").onsubmit = async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    const fd = new FormData(e.target);
    try {
      await apiFetch(`/admin/complexes/${complex.id}/pitches`, {
        method: "POST",
        body: JSON.stringify({
          name: String(fd.get("name")).trim(),
          pitchType: Number(fd.get("pitchType")),
          surface: String(fd.get("surface")),
          pricePerHour: Number(fd.get("pricePerHour")) || undefined,
          isActive: true,
        }),
      });
      showToast("Đã thêm sân mới!");
      await refreshModal();
    } catch (err) {
      showToast(err.message, "error");
      submitBtn.disabled = false;
    }
  };
}

function openPricingEditor(complex, pitch, onSaved) {
  const basePrice = defaultPriceForType(pitch.pitchType);
  let draft =
    pitch.pricingRules && pitch.pricingRules.length > 0
      ? pitch.pricingRules.map((r) => ({
          dayOfWeek: [...r.dayOfWeek],
          startTime: r.startTime,
          endTime: r.endTime,
          pricePerHour: r.pricePerHour,
          label: r.label || "",
        }))
      : [
          {
            dayOfWeek: [1, 2, 3, 4, 5],
            startTime: complex.openTime,
            endTime: "17:00",
            pricePerHour: basePrice,
            label: "Giờ thấp điểm (T2-T6)",
          },
          {
            dayOfWeek: [1, 2, 3, 4, 5],
            startTime: "17:00",
            endTime: complex.closeTime,
            pricePerHour: basePrice + 120000,
            label: "Giờ vàng (T2-T6)",
          },
          {
            dayOfWeek: [0, 6],
            startTime: complex.openTime,
            endTime: complex.closeTime,
            pricePerHour: basePrice + 150000,
            label: "Cuối tuần (T7-CN)",
          },
        ];

  const slot = document.getElementById("link-editor-slot");

  function render() {
    slot.innerHTML = `<div class="pitch-draft-card" style="margin-top:12px">
      <div class="modal-section-head">
        <h4 class="modal-section-title">Bảng giá · ${esc(pitch.name)} (${esc(complex.openTime)} – ${esc(complex.closeTime)})</h4>
        <div class="preset-row">
          <button type="button" class="btn btn-ghost btn-sm" id="pr-preset-flat">Đồng giá cả ngày</button>
          <button type="button" class="btn btn-ghost btn-sm" id="pr-preset-peak">Mẫu T2-T6 & cuối tuần</button>
        </div>
      </div>
      <div id="pr-list" class="pitch-draft-list">
        ${draft
          .map(
            (r, idx) => `<div class="pitch-draft-card" data-pr-idx="${idx}" style="background:#fff">
              <div class="modal-section-head">
                <strong style="font-size:12.5px">Khung giá #${idx + 1}</strong>
                <div class="preset-row">
                  <button type="button" class="btn btn-ghost btn-sm" data-pr-days="weekday">T2-T6</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-pr-days="weekend">T7-CN</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-pr-days="all">Cả tuần</button>
                  ${draft.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" data-pr-del="${idx}">Xóa</button>` : ""}
                </div>
              </div>
              <div class="day-picker-row">
                ${DAY_ITEMS.map(
                  (d) => `<label class="day-pill">
                    <input type="checkbox" data-pr-day="${d.v}" ${r.dayOfWeek.includes(d.v) ? "checked" : ""} />
                    <span>${d.l}</span>
                  </label>`,
                ).join("")}
              </div>
              <div class="rule-card-grid">
                <label class="field"><span>Từ (HH:mm)</span><input data-pr-field="startTime" value="${esc(r.startTime)}" /></label>
                <label class="field"><span>Đến (HH:mm)</span><input data-pr-field="endTime" value="${esc(r.endTime)}" /></label>
                <label class="field"><span>Giá/giờ (VNĐ)</span><input type="number" min="0" step="10000" data-pr-field="pricePerHour" value="${r.pricePerHour}" /></label>
                <label class="field"><span>Nhãn</span><input data-pr-field="label" value="${esc(r.label)}" placeholder="Giờ vàng..." /></label>
              </div>
            </div>`,
          )
          .join("")}
      </div>
      <div id="pr-err" class="alert alert-error hidden"></div>
      <div class="modal-actions" style="justify-content:space-between">
        <button type="button" class="btn btn-ghost btn-sm" id="pr-add">＋ Thêm khung giá</button>
        <div class="preset-row">
          <button type="button" class="btn btn-ghost btn-sm" id="pr-cancel">Đóng</button>
          <button type="button" class="btn btn-primary btn-sm" id="pr-save">Lưu bảng giá</button>
        </div>
      </div>
    </div>`;

    slot.querySelector("#pr-preset-flat").onclick = () => {
      draft = [
        {
          dayOfWeek: [0, 1, 2, 3, 4, 5, 6],
          startTime: complex.openTime,
          endTime: complex.closeTime,
          pricePerHour: basePrice,
          label: "Giá đồng nhất",
        },
      ];
      render();
    };
    slot.querySelector("#pr-preset-peak").onclick = () => {
      draft = [
        {
          dayOfWeek: [1, 2, 3, 4, 5],
          startTime: complex.openTime,
          endTime: "17:00",
          pricePerHour: basePrice,
          label: "Giờ thấp điểm (T2-T6)",
        },
        {
          dayOfWeek: [1, 2, 3, 4, 5],
          startTime: "17:00",
          endTime: complex.closeTime,
          pricePerHour: basePrice + 120000,
          label: "Giờ vàng (T2-T6)",
        },
        {
          dayOfWeek: [0, 6],
          startTime: complex.openTime,
          endTime: complex.closeTime,
          pricePerHour: basePrice + 150000,
          label: "Cuối tuần (T7-CN)",
        },
      ];
      render();
    };
    slot.querySelector("#pr-add").onclick = () => {
      draft.push({
        dayOfWeek: [1, 2, 3, 4, 5],
        startTime: "17:00",
        endTime: complex.closeTime,
        pricePerHour: basePrice + 100000,
        label: "",
      });
      render();
    };
    slot.querySelector("#pr-cancel").onclick = () => {
      slot.innerHTML = "";
    };

    slot.querySelectorAll("[data-pr-idx]").forEach((card) => {
      const idx = Number(card.dataset.prIdx);
      const item = draft[idx];
      if (!item) return;

      card.querySelectorAll("[data-pr-days]").forEach((b) => {
        b.onclick = () => {
          const mode = b.dataset.prDays;
          item.dayOfWeek =
            mode === "weekday"
              ? [1, 2, 3, 4, 5]
              : mode === "weekend"
                ? [0, 6]
                : [0, 1, 2, 3, 4, 5, 6];
          render();
        };
      });
      card.querySelectorAll("input[data-pr-day]").forEach((cb) => {
        cb.onchange = () => {
          const day = Number(cb.dataset.prDay);
          if (cb.checked) {
            if (!item.dayOfWeek.includes(day)) item.dayOfWeek.push(day);
          } else {
            item.dayOfWeek = item.dayOfWeek.filter((d) => d !== day);
          }
        };
      });
      card.querySelector('[data-pr-field="startTime"]').oninput = (e) => {
        item.startTime = e.target.value;
      };
      card.querySelector('[data-pr-field="endTime"]').oninput = (e) => {
        item.endTime = e.target.value;
      };
      card.querySelector('[data-pr-field="pricePerHour"]').oninput = (e) => {
        item.pricePerHour = Number(e.target.value) || 0;
      };
      card.querySelector('[data-pr-field="label"]').oninput = (e) => {
        item.label = e.target.value;
      };
      const delBtn = card.querySelector("[data-pr-del]");
      if (delBtn) {
        delBtn.onclick = () => {
          draft.splice(idx, 1);
          render();
        };
      }
    });

    slot.querySelector("#pr-save").onclick = async () => {
      const errEl = slot.querySelector("#pr-err");
      const saveBtn = slot.querySelector("#pr-save");
      errEl.classList.add("hidden");
      if (draft.some((r) => r.dayOfWeek.length === 0)) {
        errEl.textContent = "Mỗi khung giá cần chọn ít nhất 1 thứ trong tuần.";
        errEl.classList.remove("hidden");
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = "Đang lưu...";
      try {
        await apiFetch(`/admin/pitches/${pitch.id}/pricing-rules`, {
          method: "PUT",
          body: JSON.stringify({
            rules: draft.map((r) => ({
              dayOfWeek: r.dayOfWeek,
              startTime: r.startTime.trim(),
              endTime: r.endTime.trim(),
              pricePerHour: Math.max(0, Math.round(Number(r.pricePerHour) || 0)),
              ...(r.label.trim() ? { label: r.label.trim() } : {}),
            })),
          }),
        });
        showToast(`Đã cập nhật bảng giá cho ${pitch.name}!`);
        await onSaved();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
        saveBtn.disabled = false;
        saveBtn.textContent = "Lưu bảng giá";
      }
    };
  }

  render();
  slot.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

/* ==================== USERS ==================== */
async function renderUsers(root) {
  const f = state.filters.users;
  const qs = new URLSearchParams({
    page: String(f.page),
    limit: String(f.limit || 15),
    ...(f.role ? { role: f.role } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.search ? { search: f.search } : {}),
  });
  const data = await apiFetch(`/admin/users?${qs}`);

  root.innerHTML = `
    <div class="toolbar">
      <input type="search" id="us-search" placeholder="Tìm họ tên, email, số điện thoại..." value="${esc(f.search)}" />
      <select id="us-role">
        <option value="">Tất cả vai trò</option>
        <option value="OWNER" ${f.role === "OWNER" ? "selected" : ""}>Chủ sân</option>
        <option value="USER" ${f.role === "USER" ? "selected" : ""}>Cầu thủ</option>
        <option value="ADMIN" ${f.role === "ADMIN" ? "selected" : ""}>Admin</option>
      </select>
      <select id="us-status">
        <option value="">Tất cả trạng thái</option>
        <option value="ACTIVE" ${f.status === "ACTIVE" ? "selected" : ""}>Hoạt động</option>
        <option value="SUSPENDED" ${f.status === "SUSPENDED" ? "selected" : ""}>Tạm khóa</option>
      </select>
      <button class="btn btn-ghost btn-sm" id="us-filter-btn">Lọc</button>
      <button class="btn btn-primary btn-sm" id="us-create-btn">＋ Tạo tài khoản</button>
    </div>

    <div class="panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Người dùng</th>
              <th>Vai trò</th>
              <th>Trạng thái</th>
              <th>Hoạt động</th>
              <th>Uy tín</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            ${
              data.items.length
                ? data.items
                    .map((u) => {
                      const isSelf = u.id === state.user.id;
                      const score = u.playerProfile?.reliabilityScore ?? 100;
                      const ownedCount = u._count.ownedComplexes || 0;
                      const activity =
                        u.role === "OWNER" || ownedCount > 0
                          ? `<button type="button" class="link-btn" data-owner-complexes="${esc(u.id)}">${ownedCount} cụm sân ↗</button>`
                          : `${u._count.bookings} đơn · ${u._count.teamMemberships} đội · ${u._count.createdMatches} kèo`;
                      return `<tr>
                        <td>
                          <div class="cell-title">${esc(u.fullName)}${isSelf ? " (Bạn)" : ""}</div>
                          <div class="cell-sub">${esc(u.email)} · ${esc(u.phone || "Chưa có SĐT")}</div>
                        </td>
                        <td>${roleBadge(u.role)}</td>
                        <td>${userStatusBadge(u.status)}</td>
                        <td>${activity}</td>
                        <td>${u.role === "USER" ? `<strong>${score}/100</strong>` : `<span class="cell-sub">—</span>`}</td>
                        <td class="actions-cell">
                          <div class="actions-group">
                            <button class="btn btn-ghost btn-sm" data-edit-user="${esc(u.id)}">Chỉnh sửa</button>
                            ${
                              !isSelf
                                ? `<button class="btn btn-sm ${u.status === "ACTIVE" ? "btn-danger" : "btn-primary"}" data-toggle-user="${esc(u.id)}" data-next-status="${u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE"}">
                                    ${u.status === "ACTIVE" ? "Khóa" : "Mở khóa"}
                                  </button>
                                  <button class="btn btn-danger btn-sm" data-delete-user="${esc(u.id)}">Xóa</button>`
                                : ""
                            }
                          </div>
                        </td>
                      </tr>`;
                    })
                    .join("")
                : `<tr><td colspan="6" class="empty-state">Không tìm thấy người dùng phù hợp.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPagination(data.pagination, "users")}
    </div>
  `;

  const applyFilter = () => {
    f.search = root.querySelector("#us-search").value.trim();
    f.role = root.querySelector("#us-role").value;
    f.status = root.querySelector("#us-status").value;
    f.page = 1;
    renderUsers(root);
  };
  root.querySelector("#us-filter-btn").onclick = applyFilter;
  root.querySelector("#us-search").onkeydown = (e) => {
    if (e.key === "Enter") applyFilter();
  };
  root.querySelector("#us-role").onchange = applyFilter;
  root.querySelector("#us-status").onchange = applyFilter;

  root.querySelector("#us-create-btn").onclick = () => {
    openModal(
      "Tạo tài khoản mới",
      `<form id="create-user-form" class="form-stack">
        <label class="field"><span>Họ và tên</span><input name="fullName" required placeholder="Nguyễn Văn B" /></label>
        <label class="field"><span>Email</span><input name="email" type="email" required placeholder="owner2@pitchmatch.vn" /></label>
        <div class="form-grid">
          <label class="field"><span>Số điện thoại</span><input name="phone" placeholder="0901234567" /></label>
          <label class="field"><span>Vai trò</span>
            <select name="role">
              <option value="OWNER">Chủ sân (OWNER)</option>
              <option value="USER">Cầu thủ (USER)</option>
              <option value="ADMIN">Quản trị viên (ADMIN)</option>
            </select>
          </label>
        </div>
        <label class="field">
          <span>Mật khẩu (tối thiểu 8 ký tự)</span>
          <div class="password-wrap">
            <input name="password" type="password" minlength="8" required placeholder="Password123!" />
            <button type="button" class="password-toggle" data-toggle-password aria-label="Hiện mật khẩu" aria-pressed="false" title="Hiện mật khẩu">
              <svg class="icon-eye" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"></path>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
              <svg class="icon-eye-off hidden" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"></path>
                <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"></path>
                <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"></path>
                <line x1="2" y1="2" x2="22" y2="22"></line>
              </svg>
            </button>
          </div>
        </label>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="m-cancel">Hủy</button>
          <button type="submit" class="btn btn-primary">Tạo tài khoản</button>
        </div>
      </form>`,
    );
    document.getElementById("m-cancel").onclick = closeModal;
    document.getElementById("create-user-form").onsubmit = async (e) => {
      e.preventDefault();
      const submitBtn = e.target.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      submitBtn.textContent = "Đang tạo...";
      const fd = new FormData(e.target);
      try {
        await apiFetch("/admin/users", {
          method: "POST",
          body: JSON.stringify({
            fullName: String(fd.get("fullName")).trim(),
            email: String(fd.get("email")).trim(),
            phone: String(fd.get("phone")).trim() || undefined,
            password: String(fd.get("password")),
            role: String(fd.get("role")),
          }),
        });
        showToast("Đã tạo tài khoản mới!");
        closeModal();
        await renderUsers(root);
      } catch (err) {
        showToast(err.message, "error");
        submitBtn.disabled = false;
        submitBtn.textContent = "Tạo tài khoản";
      }
    };
  };

  root.querySelectorAll("[data-toggle-user]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.toggleUser;
      const nextStatus = btn.dataset.nextStatus;
      btn.disabled = true;
      try {
        await apiFetch(`/admin/users/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        });
        showToast(
          nextStatus === "SUSPENDED"
            ? "Đã tạm khóa tài khoản."
            : "Đã mở khóa tài khoản.",
        );
        await renderUsers(root);
      } catch (err) {
        showToast(err.message, "error");
        btn.disabled = false;
      }
    });
  });

  root.querySelectorAll("[data-edit-user]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const u = data.items.find((x) => x.id === btn.dataset.editUser);
      if (!u) return;
      const score = u.playerProfile?.reliabilityScore ?? 100;
      const isSelf = u.id === state.user.id;
      openModal(
        `Chỉnh sửa · ${u.fullName}`,
        `<form id="edit-user-form" class="form-stack">
          <div class="form-grid">
            <label class="field"><span>Họ và tên *</span><input name="fullName" required minlength="2" maxlength="100" value="${esc(u.fullName)}" /></label>
            <label class="field"><span>Số điện thoại</span><input name="phone" type="tel" placeholder="VD: 0901234567" value="${esc(u.phone || "")}" /></label>
          </div>
          <label class="field"><span>Vai trò</span>
            <select name="role" ${isSelf ? "disabled" : ""}>
              <option value="USER" ${u.role === "USER" ? "selected" : ""}>Cầu thủ (USER)</option>
              <option value="OWNER" ${u.role === "OWNER" ? "selected" : ""}>Chủ sân (OWNER)</option>
              <option value="ADMIN" ${u.role === "ADMIN" ? "selected" : ""}>Quản trị viên (ADMIN)</option>
            </select>
          </label>
          ${
            u.role === "USER"
              ? `<div class="form-grid">
                  <label class="field"><span>Điểm uy tín (0 - 100)</span><input name="reliabilityScore" type="number" min="0" max="100" value="${score}" /></label>
                  <label class="field"><span>Lý do điều chỉnh</span><input name="reliabilityReason" placeholder="VD: Hỗ trợ khiếu nại" /></label>
                </div>`
              : ""
          }
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" id="m-cancel">Hủy</button>
            <button type="submit" class="btn btn-primary">Lưu</button>
          </div>
        </form>`,
      );
      document.getElementById("m-cancel").onclick = closeModal;
      document.getElementById("edit-user-form").onsubmit = async (e) => {
        e.preventDefault();
        const submitBtn = e.target.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.textContent = "Đang lưu...";
        const fd = new FormData(e.target);
        const body = {
          fullName: String(fd.get("fullName") || "").trim(),
          phone: String(fd.get("phone") || "").trim(),
        };
        if (!isSelf) body.role = String(fd.get("role"));
        if (u.role === "USER" && fd.has("reliabilityScore")) {
          body.reliabilityScore = Number(fd.get("reliabilityScore"));
          const reason = String(fd.get("reliabilityReason") || "").trim();
          if (reason) body.reliabilityReason = reason;
        }
        try {
          const updated = await apiFetch(`/admin/users/${u.id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          });
          if (isSelf && updated?.user) {
            state.user = { ...state.user, ...updated.user };
            const adminNameEl = document.getElementById("admin-name");
            if (adminNameEl) adminNameEl.textContent = state.user.fullName;
            const adminAvatarEl = document.getElementById("admin-avatar");
            if (adminAvatarEl) {
              adminAvatarEl.textContent = (state.user.fullName || "A")
                .charAt(0)
                .toUpperCase();
            }
          }
          showToast("Đã cập nhật tài khoản!");
          closeModal();
          await renderUsers(root);
        } catch (err) {
          showToast(err.message, "error");
          submitBtn.disabled = false;
          submitBtn.textContent = "Lưu";
        }
      };
    });
  });

  root.querySelectorAll("[data-owner-complexes]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filters.complexes = {
        status: "",
        district: "",
        ownerId: btn.dataset.ownerComplexes,
        search: "",
        page: 1,
        limit: state.filters.complexes.limit || 15,
      };
      navigate("complexes");
    });
  });

  root.querySelectorAll("[data-delete-user]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const u = data.items.find((x) => x.id === btn.dataset.deleteUser);
      if (!u) return;
      const ownedCount = u._count.ownedComplexes || 0;
      openModal(
        `Xóa tài khoản · ${u.fullName}`,
        ownedCount > 0
          ? `<div class="form-stack">
              <div class="alert alert-error">Không thể xóa <strong>${esc(u.fullName)}</strong> vì đang quản lý <strong>${ownedCount} cụm sân</strong>. Hãy chuyển chủ sân cho các cụm sân này trước khi xóa tài khoản.</div>
              <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="m-cancel">Đóng</button>
                <button type="button" class="btn btn-primary" id="m-view-owner-cx">Xem ${ownedCount} cụm sân ↗</button>
              </div>
            </div>`
          : `<div class="form-stack">
              <p>Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản <strong>${esc(u.fullName)}</strong> (${esc(u.email)})? Thao tác này không thể hoàn tác.</p>
              <div id="del-user-err" class="alert alert-error hidden"></div>
              <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="m-cancel">Hủy</button>
                <button type="button" class="btn btn-danger" id="m-confirm-del-user">Xác nhận xóa</button>
              </div>
            </div>`,
      );
      document.getElementById("m-cancel").onclick = closeModal;
      const viewCxBtn = document.getElementById("m-view-owner-cx");
      if (viewCxBtn) {
        viewCxBtn.onclick = () => {
          closeModal();
          state.filters.complexes = {
            status: "",
            district: "",
            ownerId: u.id,
            search: "",
            page: 1,
            limit: state.filters.complexes.limit || 15,
          };
          navigate("complexes");
        };
      }
      const confirmBtn = document.getElementById("m-confirm-del-user");
      if (confirmBtn) {
        confirmBtn.onclick = async () => {
          const errBox = document.getElementById("del-user-err");
          confirmBtn.disabled = true;
          confirmBtn.textContent = "Đang xóa...";
          try {
            await apiFetch(`/admin/users/${u.id}`, { method: "DELETE" });
            showToast(`Đã xóa tài khoản ${u.fullName}.`);
            closeModal();
            await renderUsers(root);
          } catch (err) {
            errBox.textContent = err.message;
            errBox.classList.remove("hidden");
            confirmBtn.disabled = false;
            confirmBtn.textContent = "Xác nhận xóa";
          }
        };
      }
    });
  });

  bindPagination(root);
}

/* ==================== MATCHES ==================== */
async function renderMatches(root) {
  const f = state.filters.matches;
  const qs = new URLSearchParams({
    page: String(f.page),
    limit: String(f.limit || 15),
    ...(f.status ? { status: f.status } : {}),
    ...(f.mode ? { mode: f.mode } : {}),
    ...(f.search ? { search: f.search } : {}),
  });
  const data = await apiFetch(`/admin/matches?${qs}`);

  root.innerHTML = `
    <div class="toolbar">
      <input type="search" id="mt-search" placeholder="Tìm đội bóng, chủ kèo, cụm sân..." value="${esc(f.search)}" />
      <select id="mt-mode">
        <option value="">Mọi hình thức</option>
        <option value="VERSUS_TEAM" ${f.mode === "VERSUS_TEAM" ? "selected" : ""}>Đối đầu</option>
        <option value="INTERNAL" ${f.mode === "INTERNAL" ? "selected" : ""}>Nội bộ</option>
      </select>
      <select id="mt-status">
        <option value="">Tất cả trạng thái</option>
        <option value="LOOKING_FOR_OPPONENT" ${f.status === "LOOKING_FOR_OPPONENT" ? "selected" : ""}>Tìm đối thủ</option>
        <option value="SCHEDULED" ${f.status === "SCHEDULED" ? "selected" : ""}>Đã lên lịch</option>
        <option value="IN_PROGRESS" ${f.status === "IN_PROGRESS" ? "selected" : ""}>Đang diễn ra</option>
        <option value="COMPLETED" ${f.status === "COMPLETED" ? "selected" : ""}>Hoàn thành</option>
        <option value="CANCELLED" ${f.status === "CANCELLED" ? "selected" : ""}>Đã hủy</option>
      </select>
      <button class="btn btn-primary btn-sm" id="mt-filter-btn">Lọc</button>
    </div>

    <div class="panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Kèo bóng</th>
              <th>Địa điểm & Giờ đá</th>
              <th>Vãng lai</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            ${
              data.items.length
                ? data.items
                    .map((m) => {
                      const modeTag =
                        m.mode === "INTERNAL"
                          ? `<span class="badge badge-neutral">Nội bộ</span>`
                          : `<span class="badge badge-info">Đối đầu</span>`;
                      const pickupStatusMap = {
                        OPEN: "Đang tuyển",
                        FULL: "Đã đủ",
                        CLOSED: "Đã đóng",
                      };
                      const pickup = m.pickupPost
                        ? `${m.pickupPost.approvedCount}/${m.pickupPost.totalNeeded} (${esc(pickupStatusMap[m.pickupPost.status] || m.pickupPost.status)})`
                        : "Không tuyển";
                      return `<tr>
                        <td>
                          <div class="cell-title">${esc(m.hostTeam.name)}${m.opponentTeam ? ` vs ${esc(m.opponentTeam.name)}` : ""}</div>
                          <div class="cell-sub">${modeTag} · Chủ kèo: ${esc(m.creator.fullName)} · ${m._count.requests} lời mời</div>
                        </td>
                        <td>
                          <div class="cell-title">${esc(m.booking.pitch.complex.name)} (${esc(m.booking.pitch.name)})</div>
                          <div class="cell-sub">${esc(formatVnDateTime(m.booking.startAt))} · ${esc(m.booking.pitch.complex.district)}</div>
                        </td>
                        <td>${pickup}</td>
                        <td>${matchStatusBadge(m.status)}</td>
                        <td class="actions-cell">
                          <div class="actions-group">
                            ${m.status === "SCHEDULED" || m.status === "IN_PROGRESS" ? `<button class="btn btn-ghost btn-sm" data-match-status="${esc(m.id)}" data-next-status="COMPLETED">Hoàn thành</button>` : ""}
                            ${m.status !== "CANCELLED" && m.status !== "COMPLETED" ? `<button class="btn btn-danger btn-sm" data-match-status="${esc(m.id)}" data-next-status="CANCELLED">Hủy kèo</button>` : ""}
                          </div>
                        </td>
                      </tr>`;
                    })
                    .join("")
                : `<tr><td colspan="5" class="empty-state">Không tìm thấy kèo bóng phù hợp.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPagination(data.pagination, "matches")}
    </div>
  `;

  const applyFilter = () => {
    f.search = root.querySelector("#mt-search").value.trim();
    f.mode = root.querySelector("#mt-mode").value;
    f.status = root.querySelector("#mt-status").value;
    f.page = 1;
    renderMatches(root);
  };
  root.querySelector("#mt-filter-btn").onclick = applyFilter;
  root.querySelector("#mt-search").onkeydown = (e) => {
    if (e.key === "Enter") applyFilter();
  };
  root.querySelector("#mt-mode").onchange = applyFilter;
  root.querySelector("#mt-status").onchange = applyFilter;

  root.querySelectorAll("[data-match-status]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.matchStatus;
      const status = btn.dataset.nextStatus;
      if (
        status === "CANCELLED" &&
        !confirm("Xác nhận hủy kèo này và đóng bài tuyển vãng lai liên quan?")
      ) {
        return;
      }
      btn.disabled = true;
      try {
        await apiFetch(`/admin/matches/${id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status }),
        });
        showToast(
          status === "CANCELLED"
            ? "Đã hủy kèo."
            : "Đã đánh dấu hoàn thành.",
        );
        await renderMatches(root);
      } catch (err) {
        showToast(err.message, "error");
        btn.disabled = false;
      }
    });
  });

  bindPagination(root);
}

/* ==================== BOOKINGS ==================== */
function refundStatusBadge(b) {
  if (b.refundStatus === "PENDING") {
    return `<span class="badge badge-warn">Chờ hoàn · ${formatVnd(b.refundAmount)} (${b.refundPercent}%)</span>`;
  }
  if (b.refundStatus === "COMPLETED") {
    return `<span class="badge badge-success">Đã hoàn · ${formatVnd(b.refundAmount)} (${b.refundPercent}%)</span>`;
  }
  if (b.refundStatus === "REJECTED") {
    return `<span class="badge badge-danger">Từ chối hoàn</span>`;
  }
  if (b.status === "CANCELLED" && b.source === "ONLINE") {
    return `<span class="badge badge-neutral">Không hoàn tiền (0%)</span>`;
  }
  return `<span class="cell-sub">—</span>`;
}

async function renderBookings(root) {
  const f = state.filters.bookings;
  const qs = new URLSearchParams({
    page: String(f.page),
    limit: String(f.limit || 15),
    ...(f.status ? { status: f.status } : {}),
    ...(f.source ? { source: f.source } : {}),
    ...(f.refundStatus ? { refundStatus: f.refundStatus } : {}),
    ...(f.date ? { date: f.date } : {}),
    ...(f.search ? { search: f.search } : {}),
  });
  const data = await apiFetch(`/admin/bookings?${qs}`);

  root.innerHTML = `
    <div class="toolbar">
      <input type="search" id="bk-search" placeholder="Tìm mã đơn, tên khách, SĐT, cụm sân..." value="${esc(f.search)}" />
      <input type="date" id="bk-date" value="${esc(f.date)}" />
      <select id="bk-source">
        <option value="">Tất cả nguồn</option>
        <option value="ONLINE" ${f.source === "ONLINE" ? "selected" : ""}>Online</option>
        <option value="WALK_IN" ${f.source === "WALK_IN" ? "selected" : ""}>Vãng lai</option>
        <option value="OWNER_BLOCK" ${f.source === "OWNER_BLOCK" ? "selected" : ""}>Khóa sân</option>
      </select>
      <select id="bk-status">
        <option value="">Tất cả trạng thái</option>
        <option value="HOLD" ${f.status === "HOLD" ? "selected" : ""}>Giữ chỗ</option>
        <option value="PENDING_CONFIRM" ${f.status === "PENDING_CONFIRM" ? "selected" : ""}>Chờ xác nhận</option>
        <option value="CONFIRMED" ${f.status === "CONFIRMED" ? "selected" : ""}>Đã xác nhận</option>
        <option value="CHECKED_IN" ${f.status === "CHECKED_IN" ? "selected" : ""}>Đã check-in</option>
        <option value="COMPLETED" ${f.status === "COMPLETED" ? "selected" : ""}>Hoàn thành</option>
        <option value="CANCELLED" ${f.status === "CANCELLED" ? "selected" : ""}>Đã hủy</option>
        <option value="EXPIRED" ${f.status === "EXPIRED" ? "selected" : ""}>Hết hạn</option>
      </select>
      <select id="bk-refund">
        <option value="">Tất cả hoàn tiền</option>
        <option value="PENDING" ${f.refundStatus === "PENDING" ? "selected" : ""}>Chờ hoàn tiền</option>
        <option value="COMPLETED" ${f.refundStatus === "COMPLETED" ? "selected" : ""}>Đã hoàn tiền</option>
        <option value="REJECTED" ${f.refundStatus === "REJECTED" ? "selected" : ""}>Từ chối hoàn</option>
        <option value="NONE" ${f.refundStatus === "NONE" ? "selected" : ""}>Không hoàn / Mất cọc</option>
      </select>
      <button class="btn btn-primary btn-sm" id="bk-filter-btn">Lọc</button>
    </div>

    <div class="panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mã đơn</th>
              <th>Khách hàng</th>
              <th>Cụm sân & Sân</th>
              <th>Nguồn</th>
              <th>Tổng tiền</th>
              <th>Trạng thái</th>
              <th>Hoàn tiền</th>
              <th style="text-align:right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            ${
              data.items.length
                ? data.items
                    .map(
                      (b) => `<tr>
                        <td><div class="cell-title">${esc(b.bookingCode)}</div><div class="cell-sub">${esc(formatVnDateTime(b.startAt))}</div></td>
                        <td><div class="cell-title">${esc(b.source === "OWNER_BLOCK" ? "Khóa bởi chủ sân" : b.guestName || b.user.fullName)}</div><div class="cell-sub">${esc(b.source === "OWNER_BLOCK" ? b.note || "—" : b.guestPhone || b.user.phone || b.user.email)}</div></td>
                        <td><div class="cell-title">${esc(b.pitch.complex.name)}</div><div class="cell-sub">${esc(b.pitch.name)} · ${esc(b.pitch.complex.district)}</div></td>
                        <td>${sourceBadge(b.source)}</td>
                        <td><strong>${b.source === "OWNER_BLOCK" ? "—" : formatVnd(b.totalAmount)}</strong></td>
                        <td>${bookingStatusBadge(b.status)}</td>
                        <td>
                          ${refundStatusBadge(b)}
                          ${b.cancelReason ? `<div class="cell-sub" style="max-width:180px;white-space:normal">${esc(b.cancelReason)}</div>` : ""}
                        </td>
                        <td>
                          <div class="actions-cell" style="justify-content:flex-end">
                            ${
                              b.refundStatus === "PENDING"
                                ? `<button class="btn btn-primary btn-sm" data-refund-id="${esc(b.id)}" data-refund-action="COMPLETED">Hoàn tiền</button>
                                   <button class="btn btn-danger btn-sm" data-refund-id="${esc(b.id)}" data-refund-action="REJECTED">Từ chối</button>`
                                : `<span class="cell-sub">—</span>`
                            }
                          </div>
                        </td>
                      </tr>`,
                    )
                    .join("")
                : `<tr><td colspan="8" class="empty-state">Không tìm thấy đơn đặt sân phù hợp.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPagination(data.pagination, "bookings")}
    </div>
  `;

  const applyFilter = () => {
    f.search = root.querySelector("#bk-search").value.trim();
    f.date = root.querySelector("#bk-date").value;
    f.source = root.querySelector("#bk-source").value;
    f.status = root.querySelector("#bk-status").value;
    f.refundStatus = root.querySelector("#bk-refund").value;
    f.page = 1;
    renderBookings(root);
  };
  root.querySelector("#bk-filter-btn").onclick = applyFilter;
  root.querySelector("#bk-search").onkeydown = (e) => {
    if (e.key === "Enter") applyFilter();
  };
  root.querySelector("#bk-date").onchange = applyFilter;
  root.querySelector("#bk-source").onchange = applyFilter;
  root.querySelector("#bk-status").onchange = applyFilter;
  root.querySelector("#bk-refund").onchange = applyFilter;

  root.querySelectorAll("[data-refund-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const bookingId = btn.dataset.refundId;
      const action = btn.dataset.refundAction;
      const b = data.items.find((x) => x.id === bookingId);
      if (!b) return;
      const isComplete = action === "COMPLETED";
      openModal(
        isComplete
          ? `Xác nhận đã hoàn tiền · ${b.bookingCode}`
          : `Từ chối hoàn tiền · ${b.bookingCode}`,
        `<form id="refund-form" class="form-stack">
          <div class="info-note">
            ${
              isComplete
                ? `Xác nhận đã chuyển hoàn <strong>${formatVnd(b.refundAmount)}</strong> (${b.refundPercent}%) cho khách <strong>${esc(b.user.fullName)}</strong>?`
                : `Từ chối yêu cầu hoàn <strong>${formatVnd(b.refundAmount)}</strong> cho khách <strong>${esc(b.user.fullName)}</strong>?`
            }
          </div>
          <label class="field">
            <span>Ghi chú ${isComplete ? "(mã GD hoàn tiền, tùy chọn)" : "(lý do từ chối)"}</span>
            <input name="note" maxlength="255" placeholder="${isComplete ? "VD: Đã CK hoàn qua Techcombank" : "VD: Vi phạm chính sách hủy"}" ${isComplete ? "" : "required"} />
          </label>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" id="m-cancel">Hủy</button>
            <button type="submit" class="btn ${isComplete ? "btn-primary" : "btn-danger"}">${isComplete ? "Xác nhận đã hoàn" : "Từ chối hoàn"}</button>
          </div>
        </form>`,
      );
      document.getElementById("m-cancel").onclick = closeModal;
      document.getElementById("refund-form").onsubmit = async (e) => {
        e.preventDefault();
        const submitBtn = e.target.querySelector('button[type="submit"]');
        const prevText = submitBtn.textContent;
        submitBtn.disabled = true;
        submitBtn.textContent = "Đang xử lý...";
        const fd = new FormData(e.target);
        const note = String(fd.get("note") || "").trim();
        try {
          await apiFetch(`/admin/bookings/${b.id}/refund`, {
            method: "PATCH",
            body: JSON.stringify({
              refundStatus: action,
              ...(note ? { note } : {}),
            }),
          });
          showToast(
            isComplete
              ? "Đã đánh dấu hoàn tiền thành công!"
              : "Đã từ chối yêu cầu hoàn tiền.",
          );
          closeModal();
          await renderBookings(root);
        } catch (err) {
          showToast(err.message, "error");
          submitBtn.disabled = false;
          submitBtn.textContent = prevText;
        }
      };
    });
  });

  bindPagination(root);
}

function bindPagination(root) {
  root.querySelectorAll("[data-page-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.pageTarget;
      const pageNum = Number(btn.dataset.pageNum);
      if (!target || !pageNum) return;
      state.filters[target].page = pageNum;
      navigate(target);
    });
  });
  root.querySelectorAll("[data-page-size-target]").forEach((sel) => {
    sel.addEventListener("change", () => {
      const target = sel.dataset.pageSizeTarget;
      const nextLimit = Number(sel.value);
      if (!target || !nextLimit) return;
      state.filters[target].limit = nextLimit;
      state.filters[target].page = 1;
      navigate(target);
    });
  });
}

/* ==================== BOOTSTRAP ==================== */
async function bootstrap() {
  document.getElementById("modal-close").onclick = closeModal;
  document.getElementById("modal-root").addEventListener("click", (e) => {
    if (e.target.id === "modal-root") closeModal();
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.page));
  });

  document.getElementById("refresh-btn").onclick = () => navigate(state.page);
  document.getElementById("menu-toggle").onclick = () => {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebar-overlay").classList.remove("hidden");
  };
  document.getElementById("sidebar-overlay").onclick = () => {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebar-overlay").classList.add("hidden");
  };

  document.getElementById("logout-btn").onclick = async () => {
    const { refresh } = getTokens();
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: refresh }),
      });
    } catch {
      // ignore
    }
    handleLogoutLocal();
  };

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-toggle-password]");
    if (!btn) return;
    e.preventDefault();
    const wrap = btn.closest(".password-wrap");
    const input = wrap?.querySelector("input");
    if (!input) return;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.setAttribute("aria-pressed", String(show));
    const label = show ? "Ẩn mật khẩu" : "Hiện mật khẩu";
    btn.setAttribute("aria-label", label);
    btn.setAttribute("title", label);
    btn.querySelector(".icon-eye")?.classList.toggle("hidden", show);
    btn.querySelector(".icon-eye-off")?.classList.toggle("hidden", !show);
  });

  document.getElementById("login-form").onsubmit = async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("login-error");
    const submitBtn = document.getElementById("login-submit");
    errEl.classList.add("hidden");
    submitBtn.disabled = true;
    submitBtn.textContent = "Đang đăng nhập...";

    try {
      const email = document.getElementById("login-email").value.trim();
      const password = document.getElementById("login-password").value;
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "Sai email hoặc mật khẩu.");
      }
      if (data.user?.role !== "ADMIN") {
        throw new Error("Tài khoản này không có quyền Quản trị viên (ADMIN).");
      }
      saveTokens(data.tokens.accessToken, data.tokens.refreshToken);
      state.user = data.user;
      showApp();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Đăng nhập Admin";
    }
  };

  const { access } = getTokens();
  if (!access) {
    handleLogoutLocal();
    return;
  }
  try {
    const me = await apiFetch("/auth/me");
    const user = me.user ?? me;
    if (user.role !== "ADMIN") {
      handleLogoutLocal();
      return;
    }
    state.user = user;
    showApp();
  } catch {
    handleLogoutLocal();
  }
}

bootstrap();
