import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import qrcodeGenerator from "qrcode-generator";

// Dùng bộ mã hoá UTF-8 thuần JS (tương thích cả dist/qrcode.mjs trên Metro/Hermes)
function encodeUtf8Bytes(input: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    let code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i += 1;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
}

// eslint-disable-next-line import/no-named-as-default-member
qrcodeGenerator.stringToBytes = encodeUtf8Bytes;

interface DarkRun {
  startCol: number;
  length: number;
}

interface QrMatrix {
  count: number;
  rows: DarkRun[][];
}

function buildQrMatrix(value: string): QrMatrix | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const qr = qrcodeGenerator(0, "M");
  qr.addData(trimmed);
  qr.make();

  const count = qr.getModuleCount();
  const rows: DarkRun[][] = [];

  for (let r = 0; r < count; r++) {
    const runs: DarkRun[] = [];
    let c = 0;
    while (c < count) {
      if (!qr.isDark(r, c)) {
        c += 1;
        continue;
      }
      const startCol = c;
      while (c < count && qr.isDark(r, c)) {
        c += 1;
      }
      runs.push({ startCol, length: c - startCol });
    }
    rows.push(runs);
  }

  return { count, rows };
}

interface QrCodeProps {
  value: string;
  size?: number;
  color?: string;
  backgroundColor?: string;
  quietZoneModules?: number;
  accessibilityLabel?: string;
}

export function QrCode({
  value,
  size = 196,
  color = "#000000",
  backgroundColor = "#FFFFFF",
  quietZoneModules = 3,
  accessibilityLabel = "Mã QR check-in",
}: QrCodeProps) {
  const matrix = useMemo(() => buildQrMatrix(value), [value]);

  if (!matrix) return null;

  const totalModules = matrix.count + quietZoneModules * 2;
  const cellSize = Math.max(2, Math.floor(size / totalModules));
  const codeSize = matrix.count * cellSize;
  const quietZone = quietZoneModules * cellSize;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.wrapper,
        {
          backgroundColor,
          padding: quietZone,
        },
      ]}
    >
      <View style={{ width: codeSize, height: codeSize }}>
        {matrix.rows.map((runs, r) => (
          <View
            key={r}
            style={{
              height: cellSize,
              width: codeSize,
              position: "relative",
            }}
          >
            {runs.map((run) => (
              <View
                key={run.startCol}
                style={{
                  position: "absolute",
                  top: 0,
                  left: run.startCol * cellSize,
                  width: run.length * cellSize,
                  height: cellSize,
                  backgroundColor: color,
                }}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 12,
    alignSelf: "center",
  },
});
