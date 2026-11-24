import countryCallingCodes from './countryCallingCodes.json';

describe('international calling code data', () => {
  test('includes a broad country and territory list with valid E.164 prefixes', () => {
    expect(countryCallingCodes.length).toBeGreaterThanOrEqual(240);
    expect(countryCallingCodes.every(country => country.iso2 && country.country && country.flag && /^\\+\\d+$/.test(country.code))).toBe(true);
  });

  test('includes key countries and preserves shared calling codes as separate choices', () => {
    expect(countryCallingCodes.find(country => country.iso2 === 'AE')).toMatchObject({ country: 'United Arab Emirates', code: '+971' });
    expect(countryCallingCodes.find(country => country.iso2 === 'LK')).toMatchObject({ country: 'Sri Lanka', code: '+94' });
    expect(countryCallingCodes.filter(country => country.code === '+1').length).toBeGreaterThan(1);
  });
});
