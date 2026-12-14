import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

const ROOT = path.resolve(__dirname);
const PUBLIC_DIR = path.join(ROOT, "public");

function computePwaIconHash(): string {
  const iconFiles = [
    path.join(PUBLIC_DIR, "favicon.svg"),
    path.join(PUBLIC_DIR, "favicon.ico"),
    path.join(PUBLIC_DIR, "icons/icon-192.png"),
    path.join(PUBLIC_DIR, "icons/icon-512.png"),
    path.join(PUBLIC_DIR, "icons/icon-maskable-192.png"),
    path.join(PUBLIC_DIR, "icons/icon-maskable-512.png"),
    path.join(PUBLIC_DIR, "icons/apple-touch-icon.png"),
    path.join(PUBLIC_DIR, "icons/favicon-32x32.png"),
    path.join(PUBLIC_DIR, "icons/favicon-16x16.png"),
  ];
  const hash = crypto.createHash("sha256");
  for (const file of iconFiles.sort((a, b) => path.basename(a).localeCompare(path.basename(b)))) {
    if (fs.existsSync(file)) {
      hash.update(path.basename(file));
      hash.update(fs.readFileSync(file));
    }
  }
  return hash.digest("hex").slice(0, 8);
}

function buildManifestJson(iconHash: string): string {
  const manifest = {
    id: "/",
    name: "超级整理师",
    short_name: "超级整理师",
    description: "2.5D 微缩房间 · 指尖收纳解压小游戏",
    start_url: "./",
    scope: "./",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FDF7EB",
    theme_color: "#F5A623",
    icons: [
      {
        src: `./icons/icon-192.png?v=${iconHash}`,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `./icons/icon-512.png?v=${iconHash}`,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `./icons/icon-maskable-192.png?v=${iconHash}`,
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: `./icons/icon-maskable-512.png?v=${iconHash}`,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: `./favicon.svg?v=${iconHash}`,
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
  return JSON.stringify(manifest, null, 2) + "\n";
}

/**
 * Automatically stamps a content-derived SHA-256 icon hash (?v=<hash>) into index.html,
 * manifest.webmanifest, and sw.js on every dev/build so Chromium/Android/Desktop PWAs
 * automatically detect icon updates and refresh the user's installed app icon.
 */
function pwaAutoIconVersionPlugin(): Plugin {
  let iconHash = computePwaIconHash();

  return {
    name: "pwa-auto-icon-version",
    buildStart() {
      iconHash = computePwaIconHash();
    },
    transformIndexHtml(html) {
      iconHash = computePwaIconHash();
      return html
        .replace(/__ICON_HASH__/g, iconHash)
        .replace(/__BUILD_HASH__/g, "dev");
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanPath = (req.url ?? "").split("?")[0];
        if (cleanPath === "/manifest.webmanifest") {
          iconHash = computePwaIconHash();
          res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
          res.end(buildManifestJson(iconHash));
          return;
        }
        if (cleanPath === "/sw.js") {
          iconHash = computePwaIconHash();
          const swSrc = fs.readFileSync(path.join(PUBLIC_DIR, "sw.js"), "utf-8");
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
          res.end(
            swSrc.replace(/__ICON_HASH__/g, iconHash).replace(/__BUILD_HASH__/g, "dev")
          );
          return;
        }
        if (cleanPath === "/version.json") {
          iconHash = computePwaIconHash();
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify({ buildVersion: "dev", iconVersion: iconHash }));
          return;
        }
        next();
      });
    },
    closeBundle() {
      const distDir = path.join(ROOT, "dist");
      if (!fs.existsSync(distDir)) return;
      iconHash = computePwaIconHash();

      // Compute deterministic build hash across built JS/CSS assets + index.html + iconHash
      const buildHasher = crypto.createHash("sha256");
      buildHasher.update(iconHash);
      const indexPath = path.join(distDir, "index.html");
      let indexHtml = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, "utf-8") : "";
      buildHasher.update(indexHtml);
      const assetsDir = path.join(distDir, "assets");
      if (fs.existsSync(assetsDir)) {
        for (const entry of fs.readdirSync(assetsDir).sort()) {
          const full = path.join(assetsDir, entry);
          if (fs.statSync(full).isFile()) {
            buildHasher.update(entry);
            buildHasher.update(fs.readFileSync(full));
          }
        }
      }
      const buildHash = buildHasher.digest("hex").slice(0, 8);

      if (indexHtml) {
        indexHtml = indexHtml.replace(
          /(<meta name="app-build-version" content=")[^"]*(")/,
          `$1${buildHash}$2`
        );
        fs.writeFileSync(indexPath, indexHtml, "utf-8");
      }

      fs.writeFileSync(
        path.join(distDir, "manifest.webmanifest"),
        buildManifestJson(iconHash),
        "utf-8"
      );
      fs.writeFileSync(
        path.join(distDir, "version.json"),
        JSON.stringify({ buildVersion: buildHash, iconVersion: iconHash }, null, 2) + "\n",
        "utf-8"
      );
      const swDistPath = path.join(distDir, "sw.js");
      if (fs.existsSync(swDistPath)) {
        const swContent = fs.readFileSync(swDistPath, "utf-8");
        fs.writeFileSync(
          swDistPath,
          swContent
            .replace(/__ICON_HASH__/g, iconHash)
            .replace(/__BUILD_HASH__/g, buildHash),
          "utf-8"
        );
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [pwaAutoIconVersionPlugin()],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  build: {
    target: "es2020",
    outDir: "dist",
    assetsInlineLimit: 4096,
  },
});
