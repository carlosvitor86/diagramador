import {
  formatSolarCableLabel,
  resolveAcConductorMarks,
  type SolarBlockOffset,
  type SolarDcStringProtection,
  type SolarLayoutBlockId,
  type SolarPvSystemConfig,
} from './types'

export interface SolarLayoutHitBox {
  id: SolarLayoutBlockId
  label: string
  x: number
  y: number
  width: number
  height: number
}

function getBlockOffset(
  config: SolarPvSystemConfig,
  id: SolarLayoutBlockId,
): SolarBlockOffset {
  const off = config.layoutOffsets?.[id]
  return {
    dx: Number.isFinite(off?.dx) ? (off?.dx ?? 0) : 0,
    dy: Number.isFinite(off?.dy) ? (off?.dy ?? 0) : 0,
  }
}

function drawOrthoWire(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke = '#0f172a',
  strokeWidth = 1.2,
  bendXOverride?: number,
): string {
  if (Math.abs(y1 - y2) < 1.5) {
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`
  }
  const midX = bendXOverride ?? (x1 + x2) / 2
  return `<polyline points="${x1},${y1} ${midX},${y1} ${midX},${y2} ${x2},${y2}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}"/>`
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function drawGroundSymbol(cx: number, topY: number, stroke = '#0f172a', stemHeight = 14): string {
  const barY = topY + stemHeight
  return [
    `<line x1="${cx}" y1="${topY}" x2="${cx}" y2="${barY}" stroke="${stroke}" stroke-width="1.2"/>`,
    `<line x1="${cx - 12}" y1="${barY}" x2="${cx + 12}" y2="${barY}" stroke="${stroke}" stroke-width="1.3"/>`,
    `<line x1="${cx - 8.5}" y1="${barY + 3.5}" x2="${cx + 8.5}" y2="${barY + 3.5}" stroke="${stroke}" stroke-width="1.2"/>`,
    `<line x1="${cx - 5}" y1="${barY + 7}" x2="${cx + 5}" y2="${barY + 7}" stroke="${stroke}" stroke-width="1.1"/>`,
    `<line x1="${cx - 2}" y1="${barY + 10.5}" x2="${cx + 2}" y2="${barY + 10.5}" stroke="${stroke}" stroke-width="1"/>`,
  ].join('')
}

function drawArcBreaker(
  cx: number,
  cy: number,
  poles: number,
  topLine1: string,
  topLine2: string,
  stroke = '#0f172a',
): string {
  const halfSpan = 22
  const x1 = cx - halfSpan
  const x2 = cx + halfSpan
  const arcPeakY = cy - 26
  const poleOffsets =
    poles === 1 ? [0] : poles === 2 ? [-4, 4] : [-7, 0, 7]

  const poleLines = poleOffsets
    .map(
      (dx) =>
        `<line x1="${cx + dx}" y1="${cy - 22}" x2="${cx + dx}" y2="${cy - 5}" stroke="${stroke}" stroke-width="1.2"/>`,
    )
    .join('')

  return [
    `<circle cx="${x1}" cy="${cy}" r="3.4" fill="${stroke}"/>`,
    `<circle cx="${x2}" cy="${cy}" r="3.4" fill="${stroke}"/>`,
    `<path d="M ${x1} ${cy} Q ${cx} ${arcPeakY} ${x2} ${cy}" fill="none" stroke="${stroke}" stroke-width="1.4"/>`,
    poleLines,
    topLine1
      ? `<text x="${cx}" y="${cy - 40}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${stroke}">${esc(topLine1)}</text>`
      : '',
    topLine2
      ? `<text x="${cx}" y="${cy - 26}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${stroke}">${esc(topLine2)}</text>`
      : '',
  ].join('')
}

function drawSpdBranch(
  tapX: number,
  wireY: number,
  labelLines: string[],
  labelSide: 'left' | 'bottom' = 'left',
  stroke = '#0f172a',
): string {
  const boxTop = wireY + 14
  const boxW = 10
  const boxH = 26
  const groundTop = boxTop + boxH
  const parts: string[] = [
    `<circle cx="${tapX}" cy="${wireY}" r="2.8" fill="${stroke}"/>`,
    `<line x1="${tapX}" y1="${wireY}" x2="${tapX}" y2="${boxTop}" stroke="${stroke}" stroke-width="1.2"/>`,
    `<rect x="${tapX - boxW / 2}" y="${boxTop}" width="${boxW}" height="${boxH}" fill="#ffffff" stroke="${stroke}" stroke-width="1.2"/>`,
    `<polyline points="${tapX - 8},${boxTop + 3} ${tapX - boxW / 2},${boxTop + 7} ${tapX + boxW / 2},${boxTop + 19} ${tapX + 8},${boxTop + 23}" fill="none" stroke="${stroke}" stroke-width="1.2"/>`,
    drawGroundSymbol(tapX, groundTop, stroke, 12),
  ]

  if (labelSide === 'left') {
    const lx = tapX - 18
    labelLines.forEach((line, idx) => {
      parts.push(
        `<text x="${lx}" y="${boxTop + 8 + idx * 13}" text-anchor="end" font-size="11" fill="${stroke}">${esc(line)}</text>`,
      )
    })
  } else {
    const startY = groundTop + 36
    labelLines.forEach((line, idx) => {
      parts.push(
        `<text x="${tapX - 24}" y="${startY + idx * 14}" text-anchor="start" font-size="11" fill="${stroke}">${esc(line)}</text>`,
      )
    })
  }

  return parts.join('')
}

function drawFuseSymbol(cx: number, cy: number, topLabel: string, stroke = '#0f172a'): string {
  return [
    `<rect x="${cx - 14}" y="${cy - 6}" width="28" height="12" fill="#ffffff" stroke="${stroke}" stroke-width="1.3"/>`,
    `<line x1="${cx - 14}" y1="${cy}" x2="${cx + 14}" y2="${cy}" stroke="${stroke}" stroke-width="1.1"/>`,
    `<text x="${cx}" y="${cy - 14}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${stroke}">${esc(topLabel)}</text>`,
  ].join('')
}

function drawDcIsolator(cx: number, cy: number, topLabel: string, stroke = '#0f172a'): string {
  return [
    `<circle cx="${cx - 12}" cy="${cy}" r="2.6" fill="${stroke}"/>`,
    `<circle cx="${cx + 12}" cy="${cy}" r="2.6" fill="${stroke}"/>`,
    `<line x1="${cx - 12}" y1="${cy}" x2="${cx + 10}" y2="${cy - 14}" stroke="${stroke}" stroke-width="1.5"/>`,
    `<line x1="${cx + 12}" y1="${cy - 5}" x2="${cx + 12}" y2="${cy + 5}" stroke="${stroke}" stroke-width="1.4"/>`,
    `<text x="${cx}" y="${cy - 20}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${stroke}">${esc(topLabel)}</text>`,
  ].join('')
}

/**
 * Draws NBR 5444 conductor marks on a horizontal wire segment.
 * - Phase: vertical line crossing wire
 * - Neutral: vertical line with bottom-right hook (L)
 * - PE: vertical line with bottom T-bar
 */
function drawHorizontalConductorMarks(
  cx: number,
  cy: number,
  marks: { phases: 1 | 2 | 3; hasNeutral: boolean; hasPe: boolean },
  topLabel?: string,
  stroke = '#0f172a',
): string {
  const items: Array<'P' | 'N' | 'PE'> = []
  for (let i = 0; i < marks.phases; i++) items.push('P')
  if (marks.hasNeutral) items.push('N')
  if (marks.hasPe) items.push('PE')

  const spacing = 10
  const startX = cx - ((items.length - 1) * spacing) / 2
  const parts: string[] = []

  items.forEach((kind, idx) => {
    const x = startX + idx * spacing
    parts.push(`<line x1="${x}" y1="${cy - 16}" x2="${x}" y2="${cy + 16}" stroke="${stroke}" stroke-width="1.2"/>`)
    if (kind === 'N') {
      parts.push(`<line x1="${x}" y1="${cy + 16}" x2="${x + 5.5}" y2="${cy + 16}" stroke="${stroke}" stroke-width="1.2"/>`)
    } else if (kind === 'PE') {
      parts.push(`<line x1="${x - 5}" y1="${cy + 16}" x2="${x + 5}" y2="${cy + 16}" stroke="${stroke}" stroke-width="1.2"/>`)
    }
  })

  if (topLabel) {
    parts.push(
      `<text x="${cx}" y="${cy - 26}" text-anchor="middle" font-size="11.5" fill="${stroke}">${esc(topLabel)}</text>`,
    )
  }

  return parts.join('')
}

/**
 * Draws NBR 5444 conductor marks on a vertical wire segment.
 */
function drawVerticalConductorMarks(
  cx: number,
  cy: number,
  marks: { phases: 1 | 2 | 3; hasNeutral: boolean; hasPe: boolean },
  sideLabel?: string,
  labelSide: 'left' | 'right' = 'right',
  stroke = '#0f172a',
): string {
  const items: Array<'P' | 'N' | 'PE'> = []
  for (let i = 0; i < marks.phases; i++) items.push('P')
  if (marks.hasNeutral) items.push('N')
  if (marks.hasPe) items.push('PE')

  const spacing = 9
  const startY = cy - ((items.length - 1) * spacing) / 2
  const parts: string[] = []

  items.forEach((kind, idx) => {
    const y = startY + idx * spacing
    parts.push(`<line x1="${cx - 16}" y1="${y}" x2="${cx + 16}" y2="${y}" stroke="${stroke}" stroke-width="1.2"/>`)
    if (kind === 'N') {
      parts.push(`<line x1="${cx - 16}" y1="${y}" x2="${cx - 16}" y2="${y + 5}" stroke="${stroke}" stroke-width="1.2"/>`)
    } else if (kind === 'PE') {
      parts.push(`<line x1="${cx - 16}" y1="${y - 4.5}" x2="${cx - 16}" y2="${y + 4.5}" stroke="${stroke}" stroke-width="1.2"/>`)
    }
  })

  if (sideLabel) {
    const x = labelSide === 'right' ? cx + 24 : cx - 24
    const anchor = labelSide === 'right' ? 'start' : 'end'
    parts.push(
      `<text x="${x}" y="${cy + 4}" text-anchor="${anchor}" font-size="11.5" fill="${stroke}">${esc(sideLabel)}</text>`,
    )
  }

  return parts.join('')
}

function getStringProtection(
  config: SolarPvSystemConfig,
  stringId: string,
): SolarDcStringProtection {
  return (
    config.dcProtectionBox.perString.find((p) => p.stringId === stringId) ?? {
      stringId,
      spdEnabled: true,
      spdClass: 'II',
      spdInKa: 20,
      spdImaxKa: 40,
      spdUcV: 1000,
      breakerEnabled: true,
      breakerPoles: 2,
      breakerMaxVdc: 1000,
      breakerRatingA: 20,
      fuseEnabled: false,
      isolatorEnabled: false,
    }
  )
}

export function renderSolarUnifilarSvg(config: SolarPvSystemConfig): {
  svg: string
  width: number
  height: number
  hitBoxes: SolarLayoutHitBox[]
} {
  const stroke = '#0f172a'
  const strings = config.strings
  const mppts = config.inverter.mppts.length > 0 ? config.inverter.mppts : [{ id: 'mppt_1', index: 1, stringInputs: 1 }]

  const strOff = getBlockOffset(config, 'strings')
  const dcOff = getBlockOffset(config, 'dcBox')
  const invOff = getBlockOffset(config, 'inverter')
  const acOff = getBlockOffset(config, 'acBox')
  const loadOff = getBlockOffset(config, 'consumerLoad')
  const entryOff = getBlockOffset(config, 'utilityEntry')

  // Vertical layout sizing (base coordinates before per-block offsets)
  const stringHeaderCount = Math.max(1, strings.length)
  const baseTopHeaderY = 48
  const baseStringsBlockTop = baseTopHeaderY + stringHeaderCount * 36 + 52
  const laneSpacing = 104
  const moduleW = 102
  const moduleH = 74

  // Inverter dimensions & MPPT slot coordinates
  const invW = 216
  const mpptInputRowH = 22
  const mpptBlockGap = 24
  let mpptCursorY = 0
  const mpptLayouts = mppts.map((mppt) => {
    const inputs = Math.max(1, Math.min(4, Math.trunc(mppt.stringInputs || 1)))
    const blockH = inputs * mpptInputRowH
    const topY = mpptCursorY
    mpptCursorY += blockH + mpptBlockGap
    return { mppt, inputs, topY, blockH }
  })
  const mpptContentH = Math.max(180, mpptCursorY + 18)
  const invH = Math.max(240, mpptContentH + 30)

  const stringsTotalH = Math.max(1, strings.length) * laneSpacing
  const baseInvY = Math.max(
    baseStringsBlockTop - 6,
    baseStringsBlockTop + (stringsTotalH - invH) / 2 - 10,
  )
  const baseAcBusY = Math.round(baseInvY + invH * 0.45)

  // Effective per-block origins with user drag offsets applied
  const strX = Math.max(65, 115 + strOff.dx)
  const topHeaderBaseY = Math.max(24, baseTopHeaderY + strOff.dy)
  const stringsBlockTop = topHeaderBaseY + stringHeaderCount * 36 + 52

  const dcBoxX = Math.max(240, 350 + dcOff.dx)
  const dcBoxW = 408
  const dcBoxTop = Math.max(20, baseStringsBlockTop - 28 + dcOff.dy)
  const dcBoxH = Math.max(180, strings.length * laneSpacing + 46)
  const dcStringsBlockTop = dcBoxTop + 28

  const invX = Math.max(300, 870 + invOff.dx)
  const invY = Math.max(90, baseInvY + invOff.dy)
  const acBusY = Math.round(invY + invH * 0.45)

  const acBoxX = Math.max(400, 1185 + acOff.dx)
  const acBoxW = 212
  const acBoxWireY = Math.max(120, baseAcBusY + acOff.dy)
  const acBoxTop = acBoxWireY - 96
  const acBoxH = 228

  const tapX = Math.max(450, 1520 + loadOff.dx)
  const tapBusY = config.acProtectionBox.enabled ? acBoxWireY : acBusY
  const loadY = Math.max(40, baseAcBusY + 125 + loadOff.dy)

  const entryX = Math.max(550, 1665 + entryOff.dx)
  const entryW = 415
  const entryY = Math.max(120, baseAcBusY - 125 + entryOff.dy)
  const entryH = 290
  const entryMeterCy = entryY + 125

  const lastStringBottomY =
    stringsBlockTop + Math.max(0, strings.length - 1) * laneSpacing + moduleH
  const contentRight = Math.max(
    2160,
    entryX + entryW + 90,
    tapX + 140,
    acBoxX + acBoxW + 120,
    invX + invW + 120,
  )
  const contentBottom = Math.max(
    820,
    lastStringBottomY + 110,
    dcBoxTop + dcBoxH + 80,
    invY + invH + 110,
    loadY + 140,
    entryY + entryH + 90,
  )
  const width = Math.round(contentRight)
  const height = Math.round(contentBottom)

  const hitBoxes: SolarLayoutHitBox[] = [
    {
      id: 'strings',
      label: 'Strings FV',
      x: Math.max(8, strX - 90),
      y: Math.max(8, topHeaderBaseY - 22),
      width: 310,
      height: lastStringBottomY - topHeaderBaseY + 72,
    },
    ...(config.dcProtectionBox.enabled && strings.length > 0
      ? [
          {
            id: 'dcBox' as const,
            label: 'Caixa Proteção CC',
            x: dcBoxX,
            y: dcBoxTop,
            width: dcBoxW,
            height: dcBoxH,
          },
        ]
      : []),
    {
      id: 'inverter',
      label: 'Inversor FV',
      x: invX - 12,
      y: Math.max(8, invY - 88),
      width: invW + 46,
      height: invH + (config.inverter.massEarthingEnabled ? 155 : 100),
    },
    ...(config.acProtectionBox.enabled
      ? [
          {
            id: 'acBox' as const,
            label: 'Caixa Proteção CA',
            x: acBoxX,
            y: acBoxTop,
            width: acBoxW,
            height: acBoxH,
          },
        ]
      : []),
    {
      id: 'consumerLoad',
      label: 'Carga do Consumidor',
      x: tapX - 110,
      y: loadY - 10,
      width: 220,
      height: 112,
    },
    {
      id: 'utilityEntry',
      label: 'Padrão Equatorial',
      x: entryX - 10,
      y: Math.max(8, entryY - (config.utilityEntry.showDeliveryPoint ? 170 : 12)),
      width: entryW + 20,
      height: entryH + (config.utilityEntry.showDeliveryPoint ? 215 : 60),
    },
  ]

  const parts: string[] = []

  // Background
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`)

  // 1. String header descriptions above the array
  strings.forEach((str, idx) => {
    const headerY = topHeaderBaseY + idx * 38
    const line1 = `${str.label || `STRING ${idx + 1}`} - ${str.moduleCount} Módulos de ${str.modulePowerWp}Wp da`
    const line2 = `${str.moduleBrand || 'FV'} ligados em série`
    parts.push(
      `<text x="${strX + 4}" y="${headerY}" font-size="14" font-weight="600" fill="${stroke}">${esc(line1)}</text>`,
    )
    parts.push(
      `<text x="${strX + 4}" y="${headerY + 17}" font-size="14" font-weight="600" fill="${stroke}">${esc(line2)}</text>`,
    )
  })

  // 2. DC Protection Box dashed enclosure
  if (config.dcProtectionBox.enabled && strings.length > 0) {
    parts.push(
      `<rect x="${dcBoxX}" y="${dcBoxTop}" width="${dcBoxW}" height="${dcBoxH}" fill="none" stroke="${stroke}" stroke-width="1.2" stroke-dasharray="10 6"/>`,
    )
  }

  // Compute exact (x, y) of every MPPT input dot inside inverter
  const mpptSlotCoords = new Map<string, { x: number; y: number }>()
  const slotDotX = invX + 20
  const mpptStartY = invY + 26
  mpptLayouts.forEach(({ mppt, inputs, topY, blockH }) => {
    const bracketX = invX + 34
    const y0 = mpptStartY + topY
    const y1 = y0 + blockH - 6
    parts.push(
      `<polyline points="${bracketX - 10},${y0} ${bracketX},${y0} ${bracketX},${y1} ${bracketX - 10},${y1}" fill="none" stroke="${stroke}" stroke-width="1.1"/>`,
    )
    parts.push(
      `<text x="${bracketX + 10}" y="${(y0 + y1) / 2 + 4}" font-size="12" fill="${stroke}">MPPT ${mppt.index}</text>`,
    )
    for (let s = 1; s <= inputs; s++) {
      const sy = y0 + (s - 0.5) * mpptInputRowH - 2
      parts.push(`<circle cx="${slotDotX}" cy="${sy}" r="3.2" fill="${stroke}"/>`)
      mpptSlotCoords.set(`${mppt.index}:${s}`, { x: slotDotX, y: sy })
    }
  })

  // 3. Draw each PV string lane -> DC cables -> DC Protection -> MPPT dot
  const arrayEarthX = strX - 28

  strings.forEach((str, idx) => {
    const laneTop = stringsBlockTop + idx * laneSpacing
    const wireY = laneTop + moduleH / 2
    const dcLaneTop = dcStringsBlockTop + idx * laneSpacing
    const dcWireY = dcLaneTop + moduleH / 2
    const prot = getStringProtection(config, str.id)

    // Module symbol: rectangle + chevron triangle
    parts.push(
      `<rect x="${strX}" y="${laneTop}" width="${moduleW}" height="${moduleH}" fill="#ffffff" stroke="${stroke}" stroke-width="1.3"/>`,
    )
    parts.push(
      `<polyline points="${strX + moduleW},${laneTop} ${strX + 46},${wireY} ${strX + moduleW},${laneTop + moduleH}" fill="none" stroke="${stroke}" stroke-width="1.2"/>`,
    )

    // Wire from module to DC protection box (or direct to inverter)
    const boxEntryX = config.dcProtectionBox.enabled ? dcBoxX : invX
    const seg1DestY = config.dcProtectionBox.enabled ? dcWireY : wireY
    const seg1MidX = (strX + moduleW + boxEntryX) / 2
    parts.push(drawOrthoWire(strX + moduleW, wireY, boxEntryX, seg1DestY, stroke, 1.2))
    parts.push(
      `<text x="${seg1MidX}" y="${Math.min(wireY, seg1DestY) - 8}" text-anchor="middle" font-size="11.5" fill="${stroke}">${esc(formatSolarCableLabel(str.cableToBox))}</text>`,
    )

    let currentX = boxEntryX
    let currentY = seg1DestY
    if (config.dcProtectionBox.enabled) {
      // Inside DC Protection Box
      const spdTapX = dcBoxX + 115
      const deviceStartX = dcBoxX + 225
      let cursorX = deviceStartX

      // Wire across DC box to first device
      parts.push(
        `<line x1="${dcBoxX}" y1="${dcWireY}" x2="${cursorX}" y2="${dcWireY}" stroke="${stroke}" stroke-width="1.2"/>`,
      )

      if (prot.spdEnabled) {
        const spdLines = [
          `DPS-CC-CLASSE ${prot.spdClass}`,
          `In = ${prot.spdInKa} kA`,
          `Imax = ${prot.spdImaxKa} kA`,
          ...(prot.spdUcV ? [`${prot.spdUcV}VDC`] : []),
        ]
        parts.push(drawSpdBranch(spdTapX, dcWireY, spdLines, 'left', stroke))
      }

      if (prot.breakerEnabled) {
        const brkCx = cursorX + 22
        parts.push(
          drawArcBreaker(
            brkCx,
            dcWireY,
            prot.breakerPoles,
            `DJ CC ${prot.breakerMaxVdc}VDC`,
            `${prot.breakerRatingA}A`,
            stroke,
          ),
        )
        cursorX = brkCx + 22
      }

      if (prot.fuseEnabled) {
        if (cursorX > deviceStartX) {
          parts.push(
            `<line x1="${cursorX}" y1="${dcWireY}" x2="${cursorX + 20}" y2="${dcWireY}" stroke="${stroke}" stroke-width="1.2"/>`,
          )
          cursorX += 20
        }
        const fuseCx = cursorX + 16
        parts.push(
          drawFuseSymbol(
            fuseCx,
            dcWireY,
            `gPV ${prot.fuseRatingA ?? 15}A`,
            stroke,
          ),
        )
        cursorX = fuseCx + 14
      }

      if (prot.isolatorEnabled) {
        if (cursorX > deviceStartX) {
          parts.push(
            `<line x1="${cursorX}" y1="${dcWireY}" x2="${cursorX + 18}" y2="${dcWireY}" stroke="${stroke}" stroke-width="1.2"/>`,
          )
          cursorX += 18
        }
        const isoCx = cursorX + 14
        parts.push(
          drawDcIsolator(
            isoCx,
            dcWireY,
            `SECC. ${prot.isolatorRatingA ?? 32}A`,
            stroke,
          ),
        )
        cursorX = isoCx + 12
      }

      const boxExitX = dcBoxX + dcBoxW
      parts.push(
        `<line x1="${cursorX}" y1="${dcWireY}" x2="${boxExitX}" y2="${dcWireY}" stroke="${stroke}" stroke-width="1.2"/>`,
      )
      currentX = boxExitX
      currentY = dcWireY
    }

    // Wire from DC Box (or module) to Inverter MPPT input dot
    const target = mpptSlotCoords.get(`${str.mpptIndex}:${str.inputIndex}`) ?? {
      x: slotDotX,
      y: currentY,
    }
    const bendX = invX - 36 - idx * 8
    const seg2LabelX = (currentX + bendX) / 2
    parts.push(drawOrthoWire(currentX, currentY, target.x, target.y, stroke, 1.2, bendX))
    parts.push(
      `<text x="${seg2LabelX}" y="${currentY - 8}" text-anchor="middle" font-size="11.5" fill="${stroke}">${esc(formatSolarCableLabel(str.cableToInverter))}</text>`,
    )
  })

  // Array earthing (left of modules)
  if (strings.length > 0) {
    if (config.arrayEarthing.connected) {
      parts.push(
        `<line x1="${strX}" y1="${stringsBlockTop + moduleH}" x2="${strX}" y2="${lastStringBottomY}" stroke="${stroke}" stroke-width="1.2"/>`,
      )
      parts.push(
        `<line x1="${strX}" y1="${lastStringBottomY}" x2="${arrayEarthX}" y2="${lastStringBottomY}" stroke="${stroke}" stroke-width="1.2" stroke-dasharray="6 4"/>`,
      )
      parts.push(drawGroundSymbol(arrayEarthX, lastStringBottomY, stroke, 16))
      parts.push(
        `<text x="${arrayEarthX - 10}" y="${lastStringBottomY + 14}" text-anchor="end" font-size="11.5" fill="${stroke}">${esc(formatSolarCableLabel(config.arrayEarthing))}</text>`,
      )
    } else {
      parts.push(
        `<rect x="${strX - 65}" y="${lastStringBottomY + 6}" width="160" height="22" rx="4" fill="#fef2f2" stroke="#dc2626" stroke-width="1.2"/>`,
      )
      parts.push(
        `<text x="${strX + 15}" y="${lastStringBottomY + 21}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#dc2626">SEM ATERRAMENTO FV (NBR 16690)</text>`,
      )
    }
  }

  // 4. Inverter block + Header + Mass Earthing
  const invHeaderLines: string[] = [
    `INVERSOR ${config.inverter.brand || 'FV'}`,
    `MODELO: ${config.inverter.model || '-'}`,
    `POTÊNCIA: ${String(config.inverter.powerKw).replace('.', ',')}kW`,
    ...(config.inverter.integratedDcSwitch ? ['CHAVE DC ACOPLADA NO INVERSOR'] : []),
  ]
  const invHeaderStartY = invY - invHeaderLines.length * 19 - 8
  invHeaderLines.forEach((line, idx) => {
    parts.push(
      `<text x="${invX}" y="${invHeaderStartY + idx * 19}" font-size="13.5" font-weight="700" fill="${stroke}">${esc(line)}</text>`,
    )
  })

  // Rounded inverter body + diagonal + DC (=) & AC (~) symbols
  parts.push(
    `<rect x="${invX}" y="${invY}" width="${invW}" height="${invH}" rx="12" ry="12" fill="none" stroke="${stroke}" stroke-width="1.4"/>`,
  )
  parts.push(
    `<line x1="${invX + invW * 0.48}" y1="${invY + invH}" x2="${invX + invW * 0.84}" y2="${invY}" stroke="${stroke}" stroke-width="1.2"/>`,
  )
  // DC '=' symbol
  parts.push(
    `<line x1="${invX + invW * 0.44}" y1="${invY + invH * 0.34}" x2="${invX + invW * 0.59}" y2="${invY + invH * 0.34}" stroke="${stroke}" stroke-width="1.4"/>`,
  )
  parts.push(
    `<line x1="${invX + invW * 0.44}" y1="${invY + invH * 0.38}" x2="${invX + invW * 0.59}" y2="${invY + invH * 0.38}" stroke="${stroke}" stroke-width="1.4"/>`,
  )
  // AC '~' sine wave
  const sinCx = invX + invW * 0.78
  const sinCy = invY + invH * 0.72
  parts.push(
    `<path d="M ${sinCx - 16} ${sinCy} Q ${sinCx - 8} ${sinCy - 12} ${sinCx} ${sinCy} T ${sinCx + 16} ${sinCy}" fill="none" stroke="${stroke}" stroke-width="1.4"/>`,
  )

  // Inverter AC terminal dot
  const invAcOutX = invX + invW - 6
  parts.push(`<circle cx="${invAcOutX}" cy="${acBusY}" r="3.4" fill="${stroke}"/>`)

  // Mass earthing of the inverter
  const invEarthX = invX + invW - 22
  const invEarthY = invY + invH
  const acPeTapX = invX + invW + 40
  if (config.inverter.massEarthingEnabled) {
    parts.push(`<circle cx="${invEarthX}" cy="${invEarthY}" r="3.2" fill="${stroke}"/>`)
    parts.push(
      `<line x1="${invEarthX}" y1="${invEarthY}" x2="${invEarthX}" y2="${invEarthY + 42}" stroke="${stroke}" stroke-width="1.1" stroke-dasharray="6 4"/>`,
    )
    parts.push(drawGroundSymbol(invEarthX, invEarthY + 42, stroke, 12))
    // Dashed tie from inverter mass earthing to AC conductor PE tap
    parts.push(`<circle cx="${acPeTapX}" cy="${acBusY}" r="3" fill="${stroke}"/>`)
    parts.push(
      `<polyline points="${invEarthX},${invEarthY + 26} ${acPeTapX},${invEarthY + 26} ${acPeTapX},${acBusY}" fill="none" stroke="${stroke}" stroke-width="1.1" stroke-dasharray="6 4"/>`,
    )
    parts.push(
      `<text x="${invEarthX - 10}" y="${invEarthY + 24}" text-anchor="end" font-size="12.5" font-weight="700" fill="${stroke}">ATERRAMENTO DA MASSA</text>`,
    )
    parts.push(
      `<text x="${invEarthX - 10}" y="${invEarthY + 40}" text-anchor="end" font-size="12.5" font-weight="700" fill="${stroke}">DO INVERSOR</text>`,
    )
    parts.push(
      `<text x="${invEarthX + 10}" y="${invEarthY + 44}" font-size="11.5" fill="${stroke}">${esc(formatSolarCableLabel(config.inverter.massEarthingCable))}</text>`,
    )
  }

  // 5. AC Bus & Cable 1: Inverter -> AC Protection Box
  const acBoxEntryX = config.acProtectionBox.enabled ? acBoxX : tapX
  const acBoxEntryY = config.acProtectionBox.enabled ? acBoxWireY : tapBusY
  parts.push(drawOrthoWire(invAcOutX, acBusY, acBoxEntryX, acBoxEntryY, stroke, 1.3))
  const acMarks1 = resolveAcConductorMarks(config, 'inverterToAcBox')
  const acMarks1X = Math.max(acPeTapX + 36, (acPeTapX + acBoxEntryX) / 2 + 12)
  parts.push(
    drawHorizontalConductorMarks(
      acMarks1X,
      acBusY,
      acMarks1,
      formatSolarCableLabel(config.acConductors.inverterToAcBox),
      stroke,
    ),
  )

  // 6. AC Protection Box
  let afterAcBoxX = acBoxEntryX
  let afterAcBoxY = acBoxEntryY
  if (config.acProtectionBox.enabled) {
    parts.push(
      `<rect x="${acBoxX}" y="${acBoxTop}" width="${acBoxW}" height="${acBoxH}" fill="none" stroke="${stroke}" stroke-width="1.2" stroke-dasharray="10 6"/>`,
    )
    const acBrkCx = acBoxX + 78
    const acSpdTapX = acBoxX + 148
    parts.push(
      `<line x1="${acBoxX}" y1="${acBoxWireY}" x2="${acBrkCx - 22}" y2="${acBoxWireY}" stroke="${stroke}" stroke-width="1.3"/>`,
    )
    parts.push(
      drawArcBreaker(
        acBrkCx,
        acBoxWireY,
        config.acProtectionBox.breakerPoles,
        `DISJUNTOR In = ${config.acProtectionBox.breakerRatingA}A`,
        `TIPO "${config.acProtectionBox.breakerCurve}"`,
        stroke,
      ),
    )
    parts.push(
      `<line x1="${acBrkCx + 22}" y1="${acBoxWireY}" x2="${acBoxX + acBoxW}" y2="${acBoxWireY}" stroke="${stroke}" stroke-width="1.3"/>`,
    )

    if (config.acProtectionBox.spdEnabled) {
      parts.push(
        drawSpdBranch(
          acSpdTapX,
          acBoxWireY,
          [
            config.acProtectionBox.spdTypeLabel || `DPS-CA-CLASSE ${config.acProtectionBox.spdClass}`,
            `In = ${config.acProtectionBox.spdInKa} kA`,
            `Imax = ${config.acProtectionBox.spdImaxKa} kA`,
            `${config.acProtectionBox.spdVoltageV}V`,
          ],
          'bottom',
          stroke,
        ),
      )
    }

    afterAcBoxX = acBoxX + acBoxW
    afterAcBoxY = acBoxWireY
  }

  // 7. AC Cable 2: AC Box -> Consumer Tap
  parts.push(drawOrthoWire(afterAcBoxX, afterAcBoxY, tapX, tapBusY, stroke, 1.3))
  parts.push(
    drawHorizontalConductorMarks(
      (afterAcBoxX + tapX) / 2,
      tapBusY,
      resolveAcConductorMarks(config, 'acBoxToTap'),
      formatSolarCableLabel(config.acConductors.acBoxToTap),
      stroke,
    ),
  )

  // Consumer Load branch
  parts.push(`<circle cx="${tapX}" cy="${tapBusY}" r="2.8" fill="${stroke}"/>`)
  parts.push(
    `<line x1="${tapX}" y1="${tapBusY}" x2="${tapX}" y2="${loadY}" stroke="${stroke}" stroke-width="1.3"/>`,
  )
  parts.push(
    drawVerticalConductorMarks(
      tapX,
      (tapBusY + loadY) / 2,
      resolveAcConductorMarks(config, 'tapToConsumer'),
      formatSolarCableLabel(config.acConductors.tapToConsumer),
      'right',
      stroke,
    ),
  )

  const loadCenterY = loadY + 46
  if (config.consumerLoad.shape === 'rect') {
    parts.push(
      `<rect x="${tapX - 102}" y="${loadY}" width="204" height="92" rx="8" fill="#ffffff" stroke="${stroke}" stroke-width="1.3"/>`,
    )
  } else {
    parts.push(
      `<ellipse cx="${tapX}" cy="${loadCenterY}" rx="105" ry="46" fill="#ffffff" stroke="${stroke}" stroke-width="1.3"/>`,
    )
  }
  const loadWords = (config.consumerLoad.label || 'CARGA DO CONSUMIDOR').trim().split(/\s+/)
  if (loadWords.length >= 3) {
    const mid = Math.ceil(loadWords.length / 2)
    parts.push(
      `<text x="${tapX}" y="${loadCenterY - 4}" text-anchor="middle" font-size="14" font-weight="600" fill="${stroke}">${esc(loadWords.slice(0, mid).join(' '))}</text>`,
    )
    parts.push(
      `<text x="${tapX}" y="${loadCenterY + 16}" text-anchor="middle" font-size="14" font-weight="600" fill="${stroke}">${esc(loadWords.slice(mid).join(' '))}</text>`,
    )
  } else {
    parts.push(
      `<text x="${tapX}" y="${loadCenterY + 5}" text-anchor="middle" font-size="14" font-weight="600" fill="${stroke}">${esc(config.consumerLoad.label || 'CARGA DO CONSUMIDOR')}</text>`,
    )
  }

  // 8. AC Cable 3: Consumer Tap -> Utility Entry Box
  parts.push(drawOrthoWire(tapX, tapBusY, entryX, entryMeterCy, stroke, 1.3))
  parts.push(
    drawHorizontalConductorMarks(
      (tapX + entryX) / 2,
      tapBusY,
      resolveAcConductorMarks(config, 'tapToEntry'),
      formatSolarCableLabel(config.acConductors.tapToEntry),
      stroke,
    ),
  )

  // 9. Equatorial Utility Entry Box
  parts.push(
    `<rect x="${entryX}" y="${entryY}" width="${entryW}" height="${entryH}" fill="none" stroke="${stroke}" stroke-width="1.3"/>`,
  )

  // Delivery point & DISTRIBUIDORA / ACESSANTE division above the box
  const incomingX = entryX + entryW - 58
  const deliveryY = entryY - 96
  if (config.utilityEntry.showDeliveryPoint) {
    parts.push(
      `<line x1="${incomingX - 115}" y1="${deliveryY}" x2="${incomingX + 115}" y2="${deliveryY}" stroke="${stroke}" stroke-width="1.3"/>`,
    )
    parts.push(
      `<text x="${incomingX}" y="${deliveryY - 22}" text-anchor="middle" font-size="12" font-weight="600" fill="${stroke}">PONTO DE</text>`,
    )
    parts.push(
      `<text x="${incomingX}" y="${deliveryY - 7}" text-anchor="middle" font-size="12" font-weight="600" fill="${stroke}">ENTREGA</text>`,
    )

    // Distribuidora arrow (up)
    const markerX = incomingX - 88
    parts.push(
      `<polyline points="${markerX},${deliveryY - 4} ${markerX},${deliveryY - 58} ${markerX - 14},${deliveryY - 42}" fill="none" stroke="${stroke}" stroke-width="1.1"/>`,
    )
    parts.push(
      `<text x="${markerX - 10}" y="${deliveryY - 30}" text-anchor="end" font-size="12" fill="${stroke}">DISTRIBUIDORA</text>`,
    )

    // Acessante arrow (down)
    parts.push(
      `<polyline points="${markerX},${deliveryY + 14} ${markerX},${deliveryY + 76} ${markerX - 14},${deliveryY + 60}" fill="none" stroke="${stroke}" stroke-width="1.1"/>`,
    )
    parts.push(
      `<text x="${markerX - 10}" y="${deliveryY + 46}" text-anchor="end" font-size="12" fill="${stroke}">ACESSANTE</text>`,
    )
  }

  // Meter M + Main Breaker inside Utility Entry Box
  const meterCx = entryX + 225
  const meterCy = entryMeterCy
  const meterR = 46
  const entryBrkCx = entryX + 124

  // Incoming line from delivery point -> meter
  parts.push(
    `<polyline points="${incomingX},${deliveryY} ${incomingX},${meterCy} ${meterCx + meterR},${meterCy}" fill="none" stroke="${stroke}" stroke-width="1.3"/>`,
  )
  parts.push(
    drawVerticalConductorMarks(
      incomingX,
      entryY + 52,
      {
        phases: config.utilityEntry.supplyType === 'TRIFASICO' ? 3 : config.utilityEntry.supplyType === 'BIFASICO' ? 2 : 1,
        hasNeutral: true,
        hasPe: false,
      },
      config.utilityEntry.serviceCableLabel,
      'left',
      stroke,
    ),
  )

  // Meter circle + M
  parts.push(
    `<circle cx="${meterCx}" cy="${meterCy}" r="${meterR}" fill="#ffffff" stroke="${stroke}" stroke-width="1.3"/>`,
  )
  parts.push(
    `<text x="${meterCx}" y="${meterCy + 19}" text-anchor="middle" font-family="Georgia, serif" font-size="54" fill="${stroke}">M</text>`,
  )

  // Wire from meter -> breaker -> entry exit
  parts.push(
    `<line x1="${meterCx - meterR}" y1="${meterCy}" x2="${entryBrkCx + 22}" y2="${meterCy}" stroke="${stroke}" stroke-width="1.3"/>`,
  )
  parts.push(
    drawArcBreaker(
      entryBrkCx,
      meterCy,
      config.utilityEntry.mainBreakerPoles,
      `DISJUNTOR In = ${config.utilityEntry.mainBreakerRatingA}A`,
      `TIPO "${config.utilityEntry.mainBreakerCurve}"`,
      stroke,
    ),
  )
  parts.push(
    `<line x1="${entryX}" y1="${meterCy}" x2="${entryBrkCx - 22}" y2="${meterCy}" stroke="${stroke}" stroke-width="1.3"/>`,
  )
  parts.push(
    drawHorizontalConductorMarks(
      entryX + 54,
      meterCy,
      resolveAcConductorMarks(config, 'entryInternal'),
      undefined,
      stroke,
    ),
  )
  parts.push(
    `<text x="${entryX + 54}" y="${meterCy + 34}" text-anchor="middle" font-size="11.5" fill="${stroke}">${esc(formatSolarCableLabel({ sectionMm2: config.utilityEntry.clientCableSectionMm2, insulation: config.utilityEntry.clientCableInsulation }))}</text>`,
  )

  // Utility box text captions
  const titleWords = (config.utilityEntry.titleText || 'PADRÃO DE ENTRADA EXISTENTE DA CONCESSIONÁRIA').trim()
  parts.push(
    `<text x="${entryX + entryW / 2 + 12}" y="${entryY + 206}" text-anchor="middle" font-size="14" font-weight="500" fill="#475569">${esc(titleWords.slice(0, 28))}</text>`,
  )
  if (titleWords.length > 28) {
    parts.push(
      `<text x="${entryX + entryW / 2 + 12}" y="${entryY + 224}" text-anchor="middle" font-size="14" font-weight="500" fill="#475569">${esc(titleWords.slice(28))}</text>`,
    )
  }
  parts.push(
    `<text x="${entryX + entryW / 2 + 12}" y="${entryY + 256}" text-anchor="middle" font-size="12" font-weight="500" fill="#475569">${esc(config.utilityEntry.subtitleText || 'MEDIDOR BIDIRECIONAL A SER INSTALADO')}</text>`,
  )

  // Utility entry earthing at bottom-left
  const entryEarthX = entryX + 26
  const entryEarthY = entryY + entryH
  parts.push(`<circle cx="${entryEarthX}" cy="${entryEarthY}" r="3" fill="${stroke}"/>`)
  parts.push(
    `<line x1="${entryEarthX}" y1="${entryEarthY}" x2="${entryEarthX}" y2="${entryEarthY + 18}" stroke="${stroke}" stroke-width="1.1" stroke-dasharray="5 3"/>`,
  )
  parts.push(drawGroundSymbol(entryEarthX, entryEarthY + 18, stroke, 10))
  parts.push(
    `<text x="${entryEarthX + 10}" y="${entryEarthY + 22}" font-size="11.5" fill="${stroke}">${esc(formatSolarCableLabel({ sectionMm2: config.utilityEntry.earthingSectionMm2, insulation: config.utilityEntry.earthingInsulation }))}</text>`,
  )

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Arial, Helvetica, sans-serif">${parts.join('')}</svg>`
  return { svg, width, height, hitBoxes }
}
