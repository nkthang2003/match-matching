import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import qrcodeGenerator from "qrcode-generator";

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
}

export function QrCode({
  value,
  size = 196,
  color = "#000000",
  backgroundColor = "#FFFFFF",
  quietZoneModules = 3,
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
      accessibilityLabel="Mã QR check-in"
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
