import { defineConfig, loadEnv } from "vite";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "FORGEPAD_");
  return {
    plugins: [react()],
    resolve: {
      alias:
        mode === "private-web"
          ? [
              {
                find: /^\.\/(QuestionCoach|InterviewAISettings|LocalCoachSettings|VoiceInput|TranscriptCleanup|AuthoringPage)$/,
                replacement: fileURLToPath(
                  new URL("./src/desktopUnavailable.tsx", import.meta.url),
                ),
              },
            ]
          : [],
    },
    optimizeDeps: {
      include: [
        "@monaco-editor/react",
        "monaco-editor/esm/vs/editor/editor.api",
        "monaco-editor/esm/vs/editor/editor.all",
        "monaco-editor/esm/vs/basic-languages/cpp/cpp.js",
      ],
    },
    server: {
      proxy: { "/api": env.FORGEPAD_API_URL || "http://127.0.0.1:8000" },
    },
  };
});
