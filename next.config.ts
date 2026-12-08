import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // 侧边栏占用左下角，开发指示器移到右下角，避免遮挡外观/主题控件。
  devIndicators: {
    position: "bottom-right"
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "20mb"
    }
  }
};

export default nextConfig;
