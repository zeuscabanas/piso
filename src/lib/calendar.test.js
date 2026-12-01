import { describe, expect, it } from 'vitest';
import { absentBetween, absentOn, addDays, addMonths, agenda, assigneesFor, monthGrid, occurrences } from './calendar.js';

const dates = (ev, from, to) => occurrences(ev, from, to).map((o) => o.date);

describe('fechas', () => {
  it('suma días cruzando meses, años y cambios de hora', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30'); // cambio de hora en España
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('suma meses ajustando al último día', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 2)).toBe('2026-03-31');
    expect(addMonths('2026-11-15', 2)).toBe('2027-01-15');
  });
});

describe('occurrences', () => {
  it('evento único', () => {
    const ev = { starts_on: '2026-12-10', freq: 'none' };
    expect(dates(ev, '2026-12-01', '2026-12-31')).toEqual(['2026-12-10']);
    expect(dates(ev, '2026-12-11', '2026-12-31')).toEqual([]);
    expect(dates(ev, '2026-11-01', '2026-12-09')).toEqual([]);
  });
  it('cada semana', () => {
    const ev = { starts_on: '2026-12-01', freq: 'weekly', every: 1 };
    expect(dates(ev, '2026-12-01', '2026-12-31')).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29']);
    expect(dates(ev, '2026-11-01', '2026-11-30')).toEqual([]);
    expect(occurrences(ev, '2027-01-01', '2027-01-07')).toEqual([{ date: '2027-01-05', index: 5 }]);
  });
  it('cada 2 semanas y con fecha de fin', () => {
    const ev = { starts_on: '2026-12-01', freq: 'weekly', every: 2, until: '2027-01-12' };
    expect(dates(ev, '2026-12-01', '2027-03-01')).toEqual(['2026-12-01', '2026-12-15', '2026-12-29', '2027-01-12']);
  });
  it('cada día', () => {
    const ev = { starts_on: '2026-12-30', freq: 'daily', every: 1 };
    expect(dates(ev, '2026-12-29', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
  it('cada mes, día 31', () => {
    const ev = { starts_on: '2026-10-31', freq: 'monthly', every: 1 };
    expect(dates(ev, '2026-10-01', '2027-03-31')).toEqual(['2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']);
    expect(occurrences(ev, '2027-02-01', '2027-02-28')).toEqual([{ date: '2027-02-28', index: 4 }]);
  });
  it('coincide con recorrer día a día', () => {
    const cases = [
      { starts_on: '2026-01-05', freq: 'weekly', every: 3 },
      { starts_on: '2026-01-30', freq: 'monthly', every: 2 },
      { starts_on: '2026-02-11', freq: 'daily', every: 5, until: '2026-09-01' },
    ];
    for (const ev of cases) {
      const all = dates(ev, '2026-01-01', '2027-12-31');
      for (const [from, to] of [['2026-06-10', '2026-07-20'], ['2027-02-01', '2027-02-28'], ['2026-01-01', '2026-01-31']]) {
        expect(dates(ev, from, to)).toEqual(all.filter((d) => d >= from && d <= to));
      }
    }
  });
});

describe('turnos y agenda', () => {
  const basura = {
    id: 'e1', title: 'Basura', kind: 'task', starts_on: '2026-12-01', freq: 'weekly', every: 1, rotate: true,
    assignees: [{ member_id: 'b', position: 1 }, { member_id: 'a', position: 0 }, { member_id: 'c', position: 2 }],
  };
  it('rota entre los asignados por orden', () => {
    expect([0, 1, 2, 3].map((i) => assigneesFor(basura, i))).toEqual([['a'], ['b'], ['c'], ['a']]);
    expect(assigneesFor({ ...basura, rotate: false }, 1)).toEqual(['a', 'b', 'c']);
    expect(assigneesFor({ assignees: [] }, 0)).toEqual([]);
  });
  it('filtra por persona y marca lo hecho', () => {
    const cena = { id: 'e2', title: 'Cena', kind: 'event', starts_on: '2026-12-08', start_time: '21:00', freq: 'none', assignees: [] };
    const done = [{ event_id: 'e1', occurs_on: '2026-12-01' }];
    const all = agenda([basura, cena], done, '2026-12-01', '2026-12-14', null);
    expect(all.map((o) => [o.date, o.ev.title, o.done])).toEqual([
      ['2026-12-01', 'Basura', true],
      ['2026-12-08', 'Basura', false],
      ['2026-12-08', 'Cena', false],
    ]);
    const mine = agenda([basura, cena], done, '2026-12-01', '2026-12-14', 'b');
    expect(mine.map((o) => [o.date, o.ev.title])).toEqual([['2026-12-08', 'Basura'], ['2026-12-08', 'Cena']]);
  });
});

describe('monthGrid', () => {
  it('empieza en lunes y cubre el mes', () => {
    const g = monthGrid(2026, 11); // diciembre 2026 empieza en martes
    expect(g[0]).toBe('2026-11-30');
    expect(g.length % 7).toBe(0);
    expect(g).toContain('2026-12-31');
    expect(monthGrid(2027, 1).length).toBe(28); // febrero 2027: lunes 1 a domingo 28
  });
});

describe('ausencias', () => {
  const abs = [
    { id: 1, starts_on: '2026-12-22', ends_on: '2027-01-02' },
    { id: 2, starts_on: '2026-12-05', ends_on: '2026-12-05' },
  ];
  it('incluye el primer y el último día', () => {
    expect(absentOn(abs, '2026-12-21').map((a) => a.id)).toEqual([]);
    expect(absentOn(abs, '2026-12-22').map((a) => a.id)).toEqual([1]);
    expect(absentOn(abs, '2027-01-02').map((a) => a.id)).toEqual([1]);
    expect(absentOn(abs, '2027-01-03').map((a) => a.id)).toEqual([]);
    expect(absentOn(abs, '2026-12-05').map((a) => a.id)).toEqual([2]);
  });
  it('detecta las que solapan con un rango', () => {
    expect(absentBetween(abs, '2026-12-01', '2026-12-10').map((a) => a.id)).toEqual([2]);
    expect(absentBetween(abs, '2027-01-02', '2027-02-01').map((a) => a.id)).toEqual([1]);
    expect(absentBetween(abs, '2026-12-06', '2026-12-21')).toEqual([]);
  });
});
