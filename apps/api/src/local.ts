const areOnThisComputer = (hosts: readonly string[]): boolean =>
  hosts.length > 0 && hosts.every((host) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host));

/** Only when every host in the address is this computer. A cluster address ("+srv") never is. */
function isAddressOfThisComputer(uri: string): boolean {
  const hosts = /^mongodb:\/\/(?:[^@/]*@)?([^/?]+)/.exec(uri)?.[1]?.split(',') ?? [];
  return areOnThisComputer(hosts);
}

/**
 * Both the address and the names the database gives itself: the address alone could be a tunnel to another computer.
 */
export const isOnThisComputer = (uri: string, itsOwnNames: readonly string[]): boolean =>
  isAddressOfThisComputer(uri) && areOnThisComputer(itsOwnNames);
