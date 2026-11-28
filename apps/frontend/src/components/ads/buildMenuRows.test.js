jest.mock('../../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));

import { buildMenuRows } from './SlideElement';
import { parseOffset } from '../admin/MenuOptions';

const articles = [
  { id: 'bier', name: 'Bier', price: '2.00' },
  { id: 'ace', name: 'Frucade ACE', price: '1.50' },
  { id: 'orange', name: 'Frucade Orange', price: '1.80' },
  { id: 'wasser', name: 'Wasser', price: '1.00' },
];

describe('Getränkekarte: Aufschlag je Zeile', () => {
  test('ohne Aufschlag bleiben die Verkaufspreise', () => {
    expect(buildMenuRows(articles).map((r) => r.price)).toEqual(['2,00 €', '1,50 €', '1,80 €', '1,00 €']);
  });

  test('Aufschlag auf einzelne Artikel und auf eine Gruppe', () => {
    const rows = buildMenuRows(articles, {
      groups: [{ id: 'g', label: 'Frucade', articleIds: ['ace', 'orange'], offset: 0.5 }],
      // Aufschlag an einem Gruppenmitglied zählt nicht, die Gruppe bestimmt die Zeile
      priceOffsets: { bier: 0.5, ace: 9, wasser: -0.2 },
    });
    expect(rows).toEqual([
      { key: 'bier', name: 'Bier', price: '2,50 €' },
      { key: 'g-g', name: 'Frucade', price: 'ab 2,00 €', sub: 'ACE · Orange' },
      { key: 'wasser', name: 'Wasser', price: '0,80 €' },
    ]);
  });

  test('nie unter 0 €', () => {
    expect(buildMenuRows([articles[3]], { priceOffsets: { wasser: -5 } })[0].price).toBe('0,00 €');
  });

  test('Eingabe des Aufschlags', () => {
    expect(parseOffset('0,5')).toBe(0.5);
    expect(parseOffset('+0,50 €')).toBe(0.5);
    expect(parseOffset('−0,20')).toBe(-0.2);
    expect(parseOffset('')).toBe(0);
    expect(parseOffset('abc')).toBeNull();
  });
});
