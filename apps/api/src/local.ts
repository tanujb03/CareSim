/** A server's own address, as it names itself: a tunnel to another computer shows here. */
export const areOnThisComputer = (hosts: readonly string[]): boolean =>
  hosts.length > 0 && hosts.every((host) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host));

/** Only when every host in the address is this computer. A cluster address ("+srv") never is. */
export function isOnThisComputer(uri: string): boolean {
  const hosts = /^mongodb:\/\/(?:[^@/]*@)?([^/?]+)/.exec(uri)?.[1]?.split(',') ?? [];
  return areOnThisComputer(hosts);
}
