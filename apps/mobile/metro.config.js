// Expo's defaults already handle the pnpm monorepo. Two things they do not cover:
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const appOrigin = path.join(__dirname, "package.json");

// 1. Shared packages have their own devDependency copies of these. The app must load exactly one of each
//    ("Invalid hook call", "No QueryClient set"), so they always resolve from the app.
const SINGLETONS = /^(react|react-native|@tanstack\/react-query)($|\/)/;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (SINGLETONS.test(moduleName)) {
    return context.resolveRequest({ ...context, originModulePath: appOrigin }, moduleName, platform);
  }
  // 2. @loop/api-client ships TypeScript source whose relative imports end in ".js".
  if (moduleName.startsWith(".") && moduleName.endsWith(".js") && /[\\/]packages[\\/]api-client[\\/]src[\\/]/.test(context.originModulePath)) {
    return context.resolveRequest(context, moduleName.slice(0, -3), platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
