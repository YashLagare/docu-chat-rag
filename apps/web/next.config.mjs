const nextConfig = {
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  async rewrites() {
    const apiOrigin = process.env.API_ORIGIN?.replace(/\/+$/, "");
    if (!apiOrigin) return [];

    return [{
      source: "/api/:path*",
      destination: `${apiOrigin}/api/:path*`
    }];
  }
};

export default nextConfig;
