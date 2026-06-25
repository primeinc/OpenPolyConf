interface OpcLogoProps {
  width?: number
  // Colors for the wordmark text — default to "on dark" (white/cyan)
  openColor?: string
  polyColor?: string
  confColor?: string
}

export default function OpcLogo({
  width = 240,
  openColor = '#ffffff',
  polyColor = '#22d3ee',
  confColor = '#ffffff',
}: OpcLogoProps) {
  // viewBox trims the ~130px of empty space left of the hexagon so the logo centres correctly
  const height = Math.round(width * (132 / 550))
  return (
    <svg
      width={width}
      height={height}
      viewBox="130 14 550 132"
      role="img"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="OpenPolyConf"
    >
      {/* Outer hexagon */}
      <polygon points="140,50 195,20 250,50 250,110 195,140 140,110" fill="#0891b2" />
      {/* Inner hexagon */}
      <polygon points="147,54 195,27 243,54 243,106 195,133 147,106" fill="#0c4a6e" />

      {/* Phone body */}
      <rect x="178" y="62" width="34" height="22" rx="3" fill="#0891b2" />
      {/* Speaker */}
      <circle cx="195" cy="73" r="7" fill="#0c4a6e" />
      <circle cx="195" cy="73" r="3" fill="#22d3ee" />

      {/* Keypad buttons */}
      <rect x="171" y="88" width="7" height="7" rx="1.5" fill="#22d3ee" opacity="0.9" />
      <rect x="182" y="88" width="7" height="7" rx="1.5" fill="#22d3ee" opacity="0.6" />
      <rect x="193" y="88" width="7" height="7" rx="1.5" fill="#22d3ee" opacity="0.9" />
      <rect x="204" y="88" width="7" height="7" rx="1.5" fill="#22d3ee" opacity="0.6" />
      <rect x="215" y="88" width="7" height="7" rx="1.5" fill="#22d3ee" opacity="0.9" />

      {/* Base stem + base */}
      <line x1="195" y1="118" x2="195" y2="100" stroke="#22d3ee" strokeWidth="2" opacity="0.7" />
      <rect x="180" y="114" width="30" height="7" rx="3" fill="#0891b2" />

      {/* Wordmark */}
      <text
        x="275"
        y="108"
        fontFamily="'Helvetica Neue',Arial,sans-serif"
        fontSize="58"
        fontWeight="700"
        letterSpacing="-1"
      >
        <tspan fill={openColor}>Open</tspan>
        <tspan fill={polyColor}>Poly</tspan>
        <tspan fill={confColor}>Conf</tspan>
      </text>
    </svg>
  )
}
