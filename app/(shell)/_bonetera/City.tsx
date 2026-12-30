/** The rooftops of Mexico City behind the clothesline: flat shapes in one inline SVG, no request. Decorative. */
const HOUSES: Array<[x: number, height: number, width: number, colour: string]> = [
  [0, 118, 150, '#f08a3c'], [150, 92, 120, '#f4efe6'], [270, 130, 170, '#13a7a1'], [440, 104, 110, '#e3172c'], [550, 142, 165, '#ffc814'],
  [715, 98, 130, '#7a4fc2'], [845, 128, 160, '#f7a8c4'], [1005, 100, 120, '#f4efe6'], [1125, 124, 125, '#2c9a4b'],
]
const TANKS: Array<[x: number, y: number, scale: number]> = [[70, 128, 1], [215, 154, 0.8], [505, 142, 0.95], [640, 104, 0.85], [785, 148, 1], [1070, 146, 0.8]]
const AERIALS: Array<[x: number, y: number]> = [[330, 118], [900, 120], [590, 106], [1190, 124]]

function windows(x: number, y: number, columns: number) {
  let lit = '', dark = ''
  for (let i = 0; i < columns; i++) for (let j = 0; j < 3; j++) {
    const pane = `M${x + i * 25} ${y + j * 32}h14v19h-14z`
    if ((i * 7 + j * 3) % 4) dark += pane
    else lit += pane
  }
  return <><path d={dark} fill="#1c3557" /><path d={lit} fill="#ffe58a" /></>
}

export default function City({ className }: { className: string }) {
  return (
    <div className={className} aria-hidden="true">
      <svg viewBox="0 0 1250 250" preserveAspectRatio="xMidYMax slice">
        <path d="M0 170Q150 120 270 132Q380 60 452 34Q470 26 492 40Q560 110 680 138Q760 96 838 88Q870 92 900 84Q1000 100 1250 160V250H0Z" fill="var(--far)" />
        <path d="M398 74Q440 40 452 34Q470 26 492 40Q512 60 530 80Q512 74 500 86Q482 70 468 88Q450 74 436 90Q420 74 398 74Z" fill="#fffaf0" opacity=".92" />
        <path d="M0 158H60V140H110V166H190V120H226V160H330V132H372V160H590V96H598V66H604V34H608V66H614V96H624V160H700V126H760V150H830V112H870V156H980V130H1030V160H1120V118H1160V150H1250V250H0Z" fill="var(--mid)" />
        {HOUSES.map(([x, h, w, colour]) => (
          <g key={x}>
            <path d={`M${x} ${250 - h}h${w}v${h}h-${w}z`} fill={colour} />
            <path d={`M${x} ${250 - h}h${w * 0.2}v${h}h-${w * 0.2}z`} fill="#1c1220" opacity=".16" />
            <path d={`M${x - 3} ${246 - h}h${w + 6}v9h-${w + 6}z`} fill={colour} />
            <path d={`M${x - 3} ${246 - h}h${w + 6}v9h-${w + 6}z`} fill="#fff" opacity=".35" />
            {windows(x + w * 0.2 + 13, 276 - h, Math.floor((w * 0.8 - 22) / 25))}
          </g>
        ))}
        {TANKS.map(([x, y, s]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
            <path d="M-22 0V-44Q-22-54-10-56V-62H10V-56Q22-54 22-44V0Z" fill="#231a2c" />
            <path d="M-22-14H22M-22-26H22M-22-38H22" stroke="#4a3c57" strokeWidth="3" />
            <path d="M-17-46V-4" stroke="#7a6a8a" strokeWidth="4" />
            <path d="M-26 0H26V7H-26Z" fill="#8a7f86" />
          </g>
        ))}
        {AERIALS.map(([x, y]) => (
          <path key={x} d={`M${x} ${y}V${y - 58}M${x - 20} ${y - 54}L${x + 22} ${y - 46}M${x - 13} ${y - 62}V${y - 44}M${x - 3} ${y - 60}V${y - 42}M${x + 8} ${y - 57}V${y - 40}M${x + 18} ${y - 54}V${y - 40}`} stroke="#231a2c" strokeWidth="2.6" fill="none" />
        ))}
        <path d="M925 118q2-18 12-20l2-9 5 6h6l5-6 1 12q3 6-2 10l3 14h-28q-12 4-13-12 3 8 9 5z" fill="#1c1220" />
        <path d="M118 128V104M112 128h12M118 108q-14-2-12-14 12 0 12 14q0-14 13-14 1 13-13 14" stroke="#2c9a4b" strokeWidth="3" fill="#2c9a4b" />
        <path d="M106 124h24l-3 10h-18z" fill="#b34a22" />
      </svg>
    </div>
  )
}
