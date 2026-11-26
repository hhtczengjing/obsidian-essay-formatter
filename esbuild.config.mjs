import esbuild from "esbuild";
import process from "node:process";

const production = process.argv[2] === "production";

const config = {
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "electron"],
  format: "cjs",
  target: "es2018",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  treeShaking: true,
  outfile: "main.js",
};

if (production) {
  await esbuild.build(config);
} else {
  const context = await esbuild.context(config);
  await context.watch();
  console.log("Watching plugin sources...");
}
