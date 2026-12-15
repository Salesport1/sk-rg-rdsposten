import type { HudSnapshot } from '../game/types';
import { BRIDGES, DOCKS, ISLAND_POLYGONS, ROAD_SPLINES, TUNNELS } from '../game/worldData';

interface Props {
  hud: HudSnapshot;
  onSelectAddress: (id: string) => void;
}

const MIN_X = -126;
const MAX_X = 212;
const MIN_Z = -140;
const MAX_Z = 122;

export function StockholmMinimap({ hud, onSelectAddress }: Props) {
  const width = 204;
  const height = 158;
  const scaleX = width / (MAX_X - MIN_X);
  const scaleZ = height / (MAX_Z - MIN_Z);

  const toX = (wx: number) => (wx - MIN_X) * scaleX;
  const toY = (wz: number) => (wz - MIN_Z) * scaleZ;

  return (
    <div
      className="pointer-events-auto rounded-md border border-[#c8a96e]/35 bg-[#101c28]/92 p-2.5 shadow-xl"
      style={{ width: width + 20 }}
    >
      <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold tracking-wide text-[#e8dcc2]">
        <span>Fältkarta · Stockholm</span>
        <span className="font-mono-tabular text-[#f5c451]">
          {hud.deliveriesDone}/{hud.deliveriesTotal}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block w-full rounded-sm border border-[#c8a96e]/25 bg-[#0e2a3d]"
      >
        {/* Subtle nautical chart grid */}
        <line x1={0} y1={height * 0.5} x2={width} y2={height * 0.5} stroke="#c8a96e" strokeOpacity={0.12} strokeDasharray="3 3" />
        <line x1={width * 0.45} y1={0} x2={width * 0.45} y2={height} stroke="#c8a96e" strokeOpacity={0.12} strokeDasharray="3 3" />

        {/* Real-map Polygonal Islands */}
        {ISLAND_POLYGONS.map((isl) => {
          const pts = isl.polygon.map(([px, pz]) => `${toX(px).toFixed(1)},${toY(pz).toFixed(1)}`).join(' ');
          return (
            <polygon
              key={isl.id}
              points={pts}
              fill={
                isl.surface === 'cobble'
                  ? '#9c8056'
                  : isl.surface === 'harbour'
                    ? '#545f69'
                    : isl.surface === 'forest' || isl.surface === 'island'
                      ? '#386342'
                      : '#465462'
              }
              stroke="#c8a96e"
              strokeOpacity={0.28}
              strokeWidth={0.7}
            />
          );
        })}

        {/* Flowing Streets */}
        {ROAD_SPLINES.map((r) => {
          const d = r.points
            .map(([px, pz], idx) => `${idx === 0 ? 'M' : 'L'} ${toX(px).toFixed(1)} ${toY(pz).toFixed(1)}`)
            .join(' ');
          return (
            <path
              key={r.id}
              d={d}
              fill="none"
              stroke={r.surface === 'cobble' ? '#d4b886' : '#8596a6'}
              strokeWidth={1.3}
              strokeOpacity={0.65}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}

        {/* Bridges */}
        {BRIDGES.map((b) => (
          <rect
            key={b.id}
            x={toX(b.minX)}
            y={toY(b.minZ)}
            width={Math.max(2, (b.maxX - b.minX) * scaleX)}
            height={Math.max(2, (b.maxZ - b.minZ) * scaleZ)}
            fill="#d9cdb8"
          />
        ))}

        {/* Tunnels */}
        {TUNNELS.map((t) => (
          <rect
            key={t.id}
            x={toX(t.minX)}
            y={toY(t.minZ)}
            width={(t.maxX - t.minX) * scaleX}
            height={(t.maxZ - t.minZ) * scaleZ}
            fill="#d97706"
            opacity={0.8}
          />
        ))}

        {/* Boat Piers */}
        {DOCKS.map((d) => (
          <rect
            key={d.id}
            x={toX(d.minX)}
            y={toY(d.minZ)}
            width={Math.max(2, (d.maxX - d.minX) * scaleX)}
            height={Math.max(2, (d.maxZ - d.minZ) * scaleZ)}
            fill="#8a623c"
          />
        ))}

        {/* Delivery Stops */}
        {hud.addresses.map((addr) => {
          const isTarget = hud.activeTarget?.id === addr.id;
          const cx = toX(addr.x);
          const cy = toY(addr.z);
          if (addr.delivered) {
            return (
              <circle
                key={addr.id}
                cx={cx}
                cy={cy}
                r={1.8}
                fill="#4ade80"
                opacity={0.5}
              />
            );
          }
          return (
            <g
              key={addr.id}
              onClick={() => onSelectAddress(addr.id)}
              className="cursor-pointer"
            >
              {isTarget && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={5.5}
                  fill="none"
                  stroke="#f5c451"
                  strokeWidth={1.3}
                />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={isTarget ? 3.2 : 2.5}
                fill={addr.mailType === 'package' ? '#f59e0b' : '#38bdf8'}
                stroke="#0e1b27"
                strokeWidth={0.8}
              />
            </g>
          );
        })}

        {/* Carrier Heading Pointer */}
        <g
          transform={`translate(${toX(hud.playerX)}, ${toY(hud.playerZ)}) rotate(${(-hud.playerHeading * 180) / Math.PI + 180})`}
        >
          <polygon points="0,-5.2 3.5,4 0,2.2 -3.5,4" fill="#f5c451" stroke="#0e1b27" strokeWidth={0.8} />
        </g>
      </svg>
    </div>
  );
}
