import config from "./tailwind.config";

// Only these components render inside the selection bubble's shadow root.
export default { ...config, content: ["./src/content/bubble/**/*.{ts,tsx}"] };
