import type * as browser from 'webextension-polyfill';
import { cookieToSetDetails } from '../../src/ui/common_components/ActivityItem';
import type { CookiePropertiesCleanup } from '../../src/typings/Cleanup';

const cookie: CookiePropertiesCleanup = {
  domain: '.tracker.test',
  expirationDate: 123456789,
  firstPartyDomain: '',
  hostOnly: false,
  hostname: 'tracker.test',
  httpOnly: true,
  mainDomain: 'tracker.test',
  name: 'session',
  path: '/',
  preparedCookieDomain: 'https://tracker.test/',
  sameSite: 'no_restriction',
  secure: true,
  session: false,
  storeId: '0',
  value: 'value',
};

describe('cookieToSetDetails()', () => {
  it('preserves the complete partitionKey', () => {
    const partitionKey: browser.Cookies.PartitionKey = {
      topLevelSite: 'https://example.com',
      hasCrossSiteAncestor: true,
    };

    expect(cookieToSetDetails({ ...cookie, partitionKey })).toEqual(
      expect.objectContaining({ partitionKey }),
    );
  });

  it('does not add partitionKey to an unpartitioned cookie', () => {
    expect(cookieToSetDetails(cookie)).not.toHaveProperty('partitionKey');
  });

  it('drops the domain of a host-only cookie', () => {
    expect(cookieToSetDetails({ ...cookie, hostOnly: true }).domain).toBe(
      undefined,
    );
  });
});
