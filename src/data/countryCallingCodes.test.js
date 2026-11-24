import countryCallingCodes from './countryCallingCodes.json';

describe('international calling code data', () => {
  test('includes the complete country and territory dataset with unique ISO identifiers', () => {
    expect(countryCallingCodes).toHaveLength(245);
    expect(new Set(countryCallingCodes.map(country => country.iso2)).size).toBe(245);
    expect(countryCallingCodes.every(country => country.iso2 && country.country && country.flag && /^\\+\\d{1,3}$/.test(country.code))).toBe(true);
  });

  test('uses international calling codes rather than regional area-code prefixes', () => {
    const expected = {
      AE: '+971', LK: '+94', AX: '+358', AS: '+1', AI: '+1',
      BS: '+1', MA: '+212', US: '+1', CA: '+1', RU: '+7', KZ: '+7',
      UM: '+1', TF: '+262', PN: '+64', GS: '+500', BV: '+47',
    };
    Object.entries(expected).forEach(([iso2, code]) => {
      expect(countryCallingCodes.find(country => country.iso2 === iso2)?.code).toBe(code);
    });
  });

  test('keeps countries sharing a calling code as separate selectable countries', () => {
    expect(countryCallingCodes.filter(country => country.code === '+1').length).toBeGreaterThan(20);
    expect(countryCallingCodes.filter(country => country.code === '+7')).toHaveLength(2);
  });
});
