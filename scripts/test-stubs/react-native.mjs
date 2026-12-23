// What the app uses of react-native, for unit tests in Node (see scripts/test-hooks.mjs).
export const AppState = { currentState: 'active', addEventListener: () => ({ remove() {} }) };
export const Alert = { alert() {} };
export const ToastAndroid = { SHORT: 0, LONG: 1, show() {} };
export const Platform = { OS: 'android', select: (choices) => choices.android ?? choices.default };
