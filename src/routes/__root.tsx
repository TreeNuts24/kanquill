import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import appCss from "../styles.css?url";

const APP_NAME = "Kanquill";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "color-scheme", content: "light dark" },
      { title: APP_NAME },
      {
        name: "description",
        content:
          "Kanquill is a personal portfolio concept: a fictional operations board saved locally in your browser.",
      },
      { name: "theme-color", content: "#0e4f4a" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:title", content: "Kanquill" },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://kanquill.zighresume.com/og.jpg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:image", content: "https://kanquill.zighresume.com/og.jpg" },
      { property: "og:image:alt", content: "Kanquill board screen with task columns" },
      { name: "apple-mobile-web-app-title", content: "Kanquill" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black" },
    ],
    links: [
      { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  component: () => (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script src="/theme-boot.js" />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  ),
});
