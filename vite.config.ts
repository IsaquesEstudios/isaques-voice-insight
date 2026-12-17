// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv, type ConfigEnv } from "vite";
import { fileURLToPath } from "node:url";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";

const appConfig = defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: [mcpPlugin()],
    resolve: {
      alias: [
        { find: "entities/lib/decode.js", replacement: fileURLToPath(new URL("./node_modules/entities/lib/decode.js", import.meta.url)) },
        { find: "entities/lib/encode.js", replacement: fileURLToPath(new URL("./node_modules/entities/lib/encode.js", import.meta.url)) },
        { find: /^entities$/, replacement: fileURLToPath(new URL("./node_modules/entities", import.meta.url)) },
      ],
    },
    // O teste no navegador usa o retorno oficial POST /call/web + Daily.
    // Não pré-empacotar @vapi-ai/web aqui: o SDK CJS tem interop instável no
    // build publicado e pode disparar "Class extends value #<Object>".
    build: {
      rolldownOptions: {
        output: {
          strictExecutionOrder: true,
        },
      },
    },
  },
});

export default (env: ConfigEnv) => {
  // Server credentials stay in process.env, never in client-side define values.
  Object.assign(process.env, loadEnv(env.mode, process.cwd(), ""));
  return appConfig(env);
};
