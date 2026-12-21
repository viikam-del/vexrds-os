import { ImageResponse } from "next/og";

export const alt = "Company OS — VEXRDS Operations Platform";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#0f172a",
          color: "#f8fafc",
          padding: "64px 72px",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "10px",
              background: "#2563eb",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "24px",
              fontWeight: 700,
              color: "#ffffff",
            }}
          >
            V
          </div>
          <span
            style={{
              fontSize: "22px",
              fontWeight: 600,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#94a3b8",
            }}
          >
            VEXRDS Business Operating Platform
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              fontSize: "64px",
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: "-0.02em",
            }}
          >
            Company OS
          </div>
          <div
            style={{
              fontSize: "28px",
              lineHeight: 1.4,
              color: "#cbd5e1",
              maxWidth: "880px",
            }}
          >
            One connected source of truth for Sales CRM, Field Service
            Engineering, Machine Registry, Calendar, and Management Intelligence.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "24px",
            fontSize: "20px",
            color: "#93c5fd",
          }}
        >
          <span>Customer 360</span>
          <span>•</span>
          <span>Field Dispatch</span>
          <span>•</span>
          <span>AMC &amp; Warranties</span>
          <span>•</span>
          <span>Mobile PWA</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
