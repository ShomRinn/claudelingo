import type { MetadataRoute } from "next";

/** PWA-манифест (шаг 58): добавление на домашний экран телефона. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Claudelingo",
    short_name: "Claudelingo",
    description: "Персональный тренажёр литовского языка",
    lang: "ru",
    start_url: "/",
    display: "standalone",
    background_color: "#edf0f3",
    theme_color: "#dfa31f",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
