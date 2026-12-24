const { withMainApplication } = require('expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

/**
 * Notices dead connections to the server. All requests share one HTTP/2 connection, and React Native
 * sets no timeouts on it. After losing the network it can be dead without Android closing it (with a
 * VPN like Tailscale the network never seems gone), and then every request waits on it, for minutes.
 * With a ping it is found dead within 10 seconds, and the next request opens a new one.
 *
 * Idle connections close after 30 seconds instead of 5 minutes, so the pings don't drain the battery.
 */
module.exports = function withLiveConnections(config) {
  return withMainApplication(config, (mod) => {
    const { contents } = mergeContents({
      tag: 'live-connections',
      src: mod.modResults.contents,
      anchor: /super\.onCreate\(\)/,
      offset: 1,
      comment: '//',
      newSrc: `    com.facebook.react.modules.network.OkHttpClientProvider.setOkHttpClientFactory {
      com.facebook.react.modules.network.OkHttpClientProvider.createClientBuilder()
        .pingInterval(5, java.util.concurrent.TimeUnit.SECONDS)
        .connectionPool(okhttp3.ConnectionPool(5, 30, java.util.concurrent.TimeUnit.SECONDS))
        .build()
    }`,
    });
    mod.modResults.contents = contents;
    return mod;
  });
};
