import base from "@loop/config/eslint";

export default [
  ...base,
  { ignores: [".expo/**", "ios/**", "android/**"] },
  {
    // Metro loads its config with require().
    files: ["metro.config.js"],
    languageOptions: { sourceType: "commonjs", globals: { require: "readonly", module: "writable", __dirname: "readonly" } },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];
