/**
 * What to tell someone whose sign-in failed, from the error it failed with. Android's messages
 * for "no internet" and "no such server" are the same (the name can't be looked up), so those
 * two share one message.
 *
 * `firstContact`: nothing came back from this server yet. A VPN limited to selected apps leaves out
 * an app that was just installed until the VPN reconnects (#69). Android doesn't tell the app, and
 * its requests just get no answer: only then the message says what to try.
 */
export function signInErrorMessage(e: unknown, server: string, firstContact = false): string {
  const host = server.replace(/^https?:\/\//, '');
  const message = e instanceof Error ? e.message : String(e);
  if (/timed? ?out/i.test(message)) {
    const vpn = firstContact
      ? ' If you use a VPN like Tailscale to reach it and just installed Cloudy, turn the VPN off and on again.'
      : '';
    return `${host} isn't answering. Check your internet connection.${vpn}`;
  }
  if (/unable to resolve host|unknownhost|no address associated/i.test(message)) {
    return `Can't find ${host}. Check the address and your internet connection.`;
  }
  if (/certificate|ssl|trust anchor|certpath|handshake/i.test(message)) {
    return `The certificate of ${host} isn't trusted, so Cloudy won't connect to it.`;
  }
  if (/network request failed|failed to connect|connection refused|econnrefused|connection reset/i.test(message)) {
    return `Can't reach ${host}. Check your internet connection, or your VPN if you use one.`;
  }
  // The answer wasn't an OpenID configuration: some other website, or not OpenCloud
  if (e instanceof SyntaxError || e instanceof NotOpenCloudError)
    return `${host} doesn't look like an OpenCloud server.`;
  if (/already open/i.test(message))
    return 'The browser from the last try is still open. Close it, or close and reopen Cloudy.';
  return `Couldn't sign in at ${host}: ${message}`;
}

/** The server answered, but not with what an OpenCloud server answers. */
export class NotOpenCloudError extends Error {
  constructor() {
    super('Not an OpenCloud server');
  }
}

/** The browser came back without a login code: closed, or the code went to another app. */
export const SIGN_IN_NOT_FINISHED = "Sign-in didn't finish. If Android asked which app to open it with, choose Cloudy.";
