import { transform } from "esbuild";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vitest/config";

/**
 * Compile TypeScript ourselves instead of with Vite's esbuild plugin, which reads the nearest
 * tsconfig.json. app/tsconfig.json extends expo/tsconfig.base, which only resolves when the app's
 * node_modules are installed; the harness must work without them.
 */
const tsWithoutTsconfig: Plugin = {
  name: "ts-without-tsconfig",
  enforce: "pre",
  async transform(code, id) {
    const file = id.split("?")[0];
    if (!/\.(c|m)?tsx?$/.test(file)) return null;
    const r = await transform(code, {
      loader: file.endsWith("x") ? "tsx" : "ts",
      format: "esm",
      target: "es2022",
      sourcemap: true,
      sourcefile: file,
      tsconfigRaw: { compilerOptions: { jsx: "react-jsx", useDefineForClassFields: true, verbatimModuleSyntax: false } },
    });
    return { code: r.code, map: r.map };
  },
};

export default defineConfig({
  esbuild: false,
  plugins: [tsWithoutTsconfig],
  resolve: {
    alias: {
      // App modules are tested without React Native installed.
      "@react-native-async-storage/async-storage": fileURLToPath(new URL("./src/mocks/async-storage.ts", import.meta.url)),
      "expo-secure-store": fileURLToPath(new URL("./src/mocks/secure-store.ts", import.meta.url)),
      "expo-audio": fileURLToPath(new URL("./src/mocks/expo-audio.ts", import.meta.url)),
      "react-native": fileURLToPath(new URL("./src/mocks/react-native.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 20_000,
  },
});
