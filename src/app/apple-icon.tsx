import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#000000",
          borderRadius: "40px",
        }}
      >
        <svg
          width="136"
          height="136"
          viewBox="0 0 100 100"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <ellipse
            cx="50"
            cy="50"
            rx="34"
            ry="15.5"
            transform="rotate(34 50 50)"
            stroke="#e2e2e8"
            strokeWidth="5.5"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="38"
            ry="20.5"
            transform="rotate(-42 50 50)"
            stroke="#2997ff"
            strokeWidth="8"
          />
          <path
            d="M21 31C32 23 56 31 74 49"
            stroke="#e2e2e8"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path d="M44 40L62 50L44 60Z" fill="#00f3ff" />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
