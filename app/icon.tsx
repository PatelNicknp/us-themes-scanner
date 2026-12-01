import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: 32,
          height: 32,
          background: "#eef2f6",
          borderRadius: 8,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          gap: 2,
          padding: 6,
        }}
      >
        <div style={{ width: 4, height: 8, background: "#f6d7b8", borderRadius: 2 }} />
        <div style={{ width: 4, height: 12, background: "#f0b27a", borderRadius: 2 }} />
        <div style={{ width: 4, height: 16, background: "#e38a3c", borderRadius: 2 }} />
        <div style={{ width: 4, height: 20, background: "#8a3e22", borderRadius: 2 }} />
      </div>
    ),
    size,
  );
}
