/** Minimal react-native stand-in so app modules load without React Native installed. */
export const Platform = { OS: "ios" as const, select: <T,>(o: { ios?: T; default?: T }) => o.ios ?? o.default };
export default { Platform };
