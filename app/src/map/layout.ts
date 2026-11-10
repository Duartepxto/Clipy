// Disposição do mapa: o Clipy ao centro, as equipas à volta, cada Chief
// à frente da sua equipa e os membros em leque para fora.
import type { Agent, Team } from '../../../shared/types.ts';

export interface Node { id: string; x: number; y: number; chief: boolean; central: boolean; teamId: string | null }
export interface TeamSpot { id: string; x: number; y: number; angle: number; labelSide: 'left' | 'right'; chiefId: string }
export interface Link { from: string; to: string; kind: 'team' | 'member' | 'loose' }

export function layout(agents: Agent[], teams: Team[], portrait = false) {
  const nodes = new Map<string, Node>();
  const spots: TeamSpot[] = [];
  const links: Link[] = [];
  const central = agents.find((a) => a.central);
  if (central) nodes.set(central.id, { id: central.id, x: 0, y: 0, chief: false, central: true, teamId: null });
  const live = teams.filter((t) => agents.some((a) => a.teamId === t.id)).sort((a, b) => a.createdAt - b.createdAt);
  const n = live.length;
  const rx = portrait ? 230 : 430 + Math.max(0, n - 3) * 40;
  const ry = portrait ? 380 : 250 + Math.max(0, n - 3) * 25;
  live.forEach((t, i) => {
    const angle = n === 1 ? -Math.PI / 2 : -Math.PI * (5 / 6) + (i * 2 * Math.PI) / n;
    const tx = Math.cos(angle) * rx, ty = Math.sin(angle) * ry;
    const members = agents.filter((a) => a.teamId === t.id).sort((a, b) => a.createdAt - b.createdAt);
    const chief = members.find((a) => a.id === t.chiefId) || members[0];
    spots.push({ id: t.id, x: tx, y: ty, angle, labelSide: Math.cos(angle) >= -0.1 ? 'right' : 'left', chiefId: chief.id });
    nodes.set(chief.id, { id: chief.id, x: tx, y: ty, chief: chief.id === t.chiefId, central: false, teamId: t.id });
    if (central) links.push({ from: central.id, to: chief.id, kind: 'team' });
    const rest = members.filter((a) => a.id !== chief.id);
    const spread = Math.min(1.1, 0.5 * rest.length);
    rest.forEach((a, j) => {
      const da = rest.length === 1 ? 0.35 * (i % 2 ? -1 : 1) : -spread / 2 + (spread * j) / (rest.length - 1);
      const r = 190 + (j % 2) * 30;
      nodes.set(a.id, { id: a.id, x: tx + Math.cos(angle + da) * r, y: ty + Math.sin(angle + da) * r * (portrait ? 1 : 0.9), chief: false, central: false, teamId: t.id });
      links.push({ from: chief.id, to: a.id, kind: 'member' });
    });
  });
  const loose = agents.filter((a) => !a.central && !nodes.has(a.id));
  loose.forEach((a, i) => {
    const angle = -Math.PI / 2 + Math.PI / Math.max(1, n || 1) + (i * 2 * Math.PI) / Math.max(loose.length, 5);
    nodes.set(a.id, { id: a.id, x: Math.cos(angle) * 220, y: Math.sin(angle) * 170, chief: false, central: false, teamId: null });
    if (central) links.push({ from: central.id, to: a.id, kind: 'loose' });
  });
  // posições escolhidas pelo utilizador ganham sempre
  for (const a of agents) {
    const nd = nodes.get(a.id);
    if (nd && a.pos) { nd.x = a.pos.x; nd.y = a.pos.y; }
  }
  for (const s of spots) {
    const c = nodes.get(s.chiefId);
    if (c) { s.x = c.x; s.y = c.y; }
  }
  return { nodes, spots, links };
}

export function bounds(nodes: Iterable<Node>) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  if (!isFinite(x0)) return { x0: -200, y0: -200, x1: 200, y1: 200 };
  return { x0: x0 - 110, y0: y0 - 110, x1: x1 + 110, y1: y1 + 130 };
}

/** Curva suave entre dois pontos (para as ligações). */
export function curve(a: { x: number; y: number }, b: { x: number; y: number }, bend = 0.12) {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const dx = b.x - a.x, dy = b.y - a.y;
  return `M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${(mx - dy * bend).toFixed(1)} ${(my + dx * bend).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}
