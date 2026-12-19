import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export type ParsedLapTimeRow = {
  position: number
  isClassified: boolean
  kartNumber: string
  category: string
  reportedDriverName: string
  bestLapNumber: number | null
  bestLapMs: number
  lapsCompleted: number
  totalTimeMs: number | null
  gapToLeaderMs: number | null
  gapToNextMs: number | null
  averageSpeedKmh: number | null
}

export type ParsedLapTimePdf = {
  reportTitle: string
  sessionHint: 'practice' | 'qualifying' | 'race' | 'other'
  rows: ParsedLapTimeRow[]
  pageCount: number
  rawTextPreview: string
}

type PositionedTextItem = {
  str?: string
  transform?: number[]
  width?: number
  hasEOL?: boolean
}

type TextLine = {
  y: number
  items: Array<{ x: number; width: number; text: string }>
}

type KartPointColumn =
  | 'position'
  | 'kart'
  | 'name'
  | 'bestLapNumber'
  | 'bestLap'
  | 'totalTime'
  | 'gapLeader'
  | 'gapNext'
  | 'lastLap'
  | 'laps'
  | 'speed'
  | 'state'

type KartPointHeader = Record<KartPointColumn, { x: number; center: number }>

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function parseInteger(value: string): number | null {
  if (!/^\d+$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : null
}

function parseTimeMs(value: string): number | null {
  const clean = value.trim().replace(',', '.')
  if (/^[-—–]+$/.test(clean)) return null
  if (!/^\d{1,3}(?::\d{1,2}){1,2}\.\d{1,3}$/.test(clean)) return null

  const parts = clean.split(':')
  const seconds = Number(parts[parts.length - 1])
  const minutes = parts.length >= 2 ? Number(parts[parts.length - 2]) : 0
  const hours = parts.length === 3 ? Number(parts[0]) : 0

  if (![seconds, minutes, hours].every(Number.isFinite) || seconds >= 60 || minutes >= 60) return null
  return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000)
}

function parseGapMs(value: string): number | null {
  if (/^[-—–]+$/.test(value.trim())) return null
  return parseTimeMs(value)
}

function parseSpeed(value: string): number | null {
  const clean = value.trim().replace(',', '.')
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(clean)) return null
  const speed = Number(clean)
  return Number.isFinite(speed) && speed > 0 && speed <= 250 ? speed : null
}

function makePositionedLines(items: unknown[]): TextLine[] {
  const positioned: TextLine[] = []

  for (const rawItem of items) {
    const item = rawItem as PositionedTextItem
    const text = (item.str || '').replace(/\s+/g, ' ').trim()
    const x = Number(item.transform?.[4] ?? 0)
    const y = Number(item.transform?.[5] ?? 0)
    const width = Number(item.width ?? 0)
    if (!text) continue

    let line = positioned.find(candidate => Math.abs(candidate.y - y) <= 2.2)
    if (!line) {
      line = { y, items: [] }
      positioned.push(line)
    }
    line.items.push({ x, width, text })
  }

  return positioned
    .sort((a, b) => b.y - a.y)
    .map(line => ({
      ...line,
      items: line.items.sort((a, b) => a.x - b.x),
    }))
    .filter(line => line.items.length > 0)
}

function textForLine(line: TextLine) {
  return line.items.map(item => item.text).join(' ').replace(/\s+/g, ' ').trim()
}

function headerLabel(value: string) {
  const normalized = normalizeText(value)
  return normalized === '#' ? '#' : normalized.replace(/[^A-Z0-9]/g, '')
}

function findKartPointHeader(line: TextLine): KartPointHeader | null {
  const aliases: Record<string, KartPointColumn> = {
    POS: 'position',
    '#': 'kart',
    NOME: 'name',
    MV: 'bestLapNumber',
    TMV: 'bestLap',
    TT: 'totalTime',
    GAP: 'gapLeader',
    INT: 'gapNext',
    TUV: 'lastLap',
    TV: 'laps',
    VM: 'speed',
    UF: 'state',
  }
  const found: Partial<KartPointHeader> = {}

  for (const item of line.items) {
    const key = aliases[headerLabel(item.text)]
    if (!key) continue
    found[key] = { x: item.x, center: item.x + item.width / 2 }
  }

  const required: KartPointColumn[] = [
    'position', 'kart', 'name', 'bestLapNumber', 'bestLap', 'totalTime',
    'gapLeader', 'gapNext', 'lastLap', 'laps', 'speed', 'state',
  ]
  if (required.some(key => !found[key])) return null
  return found as KartPointHeader
}

function parseKartPointRow(line: TextLine, header: KartPointHeader, ncPosition: number): ParsedLapTimeRow | null {
  const midpoint = (a: number, b: number) => (a + b) / 2
  const positionSplit = midpoint(header.position.x, header.kart.x)
  const kartSplit = midpoint(header.kart.x, header.name.x)
  const positionText = line.items
    .filter(item => item.x < positionSplit)
    .map(item => item.text)
    .join(' ')
    .trim()
  const kartNumber = line.items
    .filter(item => item.x >= positionSplit && item.x < kartSplit)
    .map(item => item.text)
    .join('')
    .trim()
  const nameParts = line.items
    .filter(item => item.x >= header.name.x - 2 && item.x < header.bestLapNumber.x - 12)
    .map(item => item.text)
  const reportedDriverName = nameParts.join(' ').replace(/\s+/g, ' ').trim()

  const positionToken = positionText.split(/\s+/)[0] || ''
  const isClassified = /^\d+$/.test(positionToken)
  if (!isClassified && positionToken !== 'NC') return null
  if (!/^[A-Za-z0-9-]{1,12}$/.test(kartNumber)) return null
  if (reportedDriverName.length < 2 || reportedDriverName.length > 100) return null

  const numericColumns: Array<Exclude<KartPointColumn, 'position' | 'kart' | 'name'>> = [
    'bestLapNumber', 'bestLap', 'totalTime', 'gapLeader', 'gapNext',
    'lastLap', 'laps', 'speed', 'state',
  ]
  const columnValues: Record<string, string[]> = {}
  for (const column of numericColumns) columnValues[column] = []

  for (const item of line.items) {
    if (item.x < header.bestLapNumber.x - 12) continue
    const center = item.x + item.width / 2
    let nearest = numericColumns[0]
    let nearestDistance = Number.POSITIVE_INFINITY
    for (const column of numericColumns) {
      const distance = Math.abs(center - header[column].center)
      if (distance < nearestDistance) {
        nearest = column
        nearestDistance = distance
      }
    }
    columnValues[nearest].push(item.text)
  }

  const value = (column: Exclude<KartPointColumn, 'position' | 'kart' | 'name'>) =>
    (columnValues[column] || []).join(' ').replace(/\s+/g, ' ').trim()

  const bestLapNumber = parseInteger(value('bestLapNumber'))
  const bestLapMs = parseTimeMs(value('bestLap'))
  const totalTimeMs = parseTimeMs(value('totalTime'))
  const lapsCompleted = parseInteger(value('laps'))
  const averageSpeedKmh = parseSpeed(value('speed'))

  if (bestLapMs === null || bestLapMs < 1000 || bestLapMs > 600000) return null
  if (lapsCompleted === null || lapsCompleted < 0 || lapsCompleted > 500) return null
  if (bestLapNumber !== null && (bestLapNumber < 1 || bestLapNumber > 500)) return null
  if (totalTimeMs !== null && (totalTimeMs < 1000 || totalTimeMs > 86400000)) return null

  return {
    position: isClassified ? Number(positionToken) : ncPosition,
    isClassified,
    kartNumber,
    category: '',
    reportedDriverName,
    bestLapNumber,
    bestLapMs,
    lapsCompleted,
    totalTimeMs,
    gapToLeaderMs: parseGapMs(value('gapLeader')),
    gapToNextMs: parseGapMs(value('gapNext')),
    averageSpeedKmh,
  }
}

function parseResultLine(line: string, hasCategoryColumn: boolean): ParsedLapTimeRow | null {
  const tokens = line.trim().split(/\s+/).filter(Boolean)
  const trailingFieldCount = 7

  if (tokens.length < (hasCategoryColumn ? 12 : 11)) return null

  const position = parseInteger(tokens[0])
  const kartNumber = tokens[1]
  if (position === null || !/^[A-Za-z0-9-]{1,12}$/.test(kartNumber)) return null

  const trailing = tokens.slice(-trailingFieldCount)
  const [
    bestLapNumberRaw,
    bestLapRaw,
    lapsRaw,
    totalTimeRaw,
    gapLeaderRaw,
    gapNextRaw,
    averageSpeedRaw,
  ] = trailing

  const bestLapMs = parseTimeMs(bestLapRaw)
  const lapsCompleted = parseInteger(lapsRaw)
  const totalTimeMs = parseTimeMs(totalTimeRaw)
  const bestLapNumber = parseInteger(bestLapNumberRaw)
  const averageSpeedKmh = parseSpeed(averageSpeedRaw)

  if (bestLapMs === null || lapsCompleted === null) return null
  if (!totalTimeMs && totalTimeMs !== 0) return null
  if (bestLapMs < 1000 || bestLapMs > 600000 || lapsCompleted > 500) return null
  if (totalTimeMs < 1000 || totalTimeMs > 86400000) return null

  const prefixLength = hasCategoryColumn ? 3 : 2
  const nameTokens = tokens.slice(prefixLength, -trailingFieldCount)
  if (nameTokens.length === 0) return null

  const category = hasCategoryColumn ? tokens[2] : ''
  const reportedDriverName = nameTokens.join(' ').replace(/\s{2,}/g, ' ').trim()
  if (reportedDriverName.length < 2 || reportedDriverName.length > 100) return null

  return {
    position,
    isClassified: true,
    kartNumber,
    category,
    reportedDriverName,
    bestLapNumber,
    bestLapMs,
    lapsCompleted,
    totalTimeMs,
    gapToLeaderMs: parseGapMs(gapLeaderRaw),
    gapToNextMs: parseGapMs(gapNextRaw),
    averageSpeedKmh,
  }
}

function getSessionHint(text: string): ParsedLapTimePdf['sessionHint'] {
  const normalized = normalizeText(text)
  if (/TOMADA DE TEMPO|CLASSIFICACAO|QUALIFY|GRID DE LARGADA/.test(normalized)) return 'qualifying'
  if (/TREINO|PRACTICE/.test(normalized)) return 'practice'
  if (/RESULTADOS DE PROVAS|RESULTADO FINAL|CORRIDA|PROVA/.test(normalized)) return 'race'
  return 'other'
}

export async function parseLapTimePdf(file: File): Promise<ParsedLapTimePdf> {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Selecione um arquivo PDF.')
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('O PDF deve ter no máximo 15 MB.')
  }
  if (file.size < 8) throw new Error('O arquivo selecionado está vazio ou incompleto.')

  const prefix = await file.slice(0, 5).text()
  if (!prefix.startsWith('%PDF-')) throw new Error('O arquivo selecionado não parece ser um PDF válido.')

  const data = new Uint8Array(await file.arrayBuffer())
  const loadingTask = pdfjsLib.getDocument({ data })
  const document = await loadingTask.promise

  if (document.numPages > 80) {
    await loadingTask.destroy()
    throw new Error('O relatório tem mais de 80 páginas. Divida o arquivo antes de importar.')
  }

  const positionedPages: TextLine[][] = []
  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber)
      const content = await page.getTextContent()
      positionedPages.push(makePositionedLines(content.items))
      page.cleanup()
    }
  } finally {
    await loadingTask.destroy()
  }

  const positionedLines = positionedPages.flat()
  const allLines = positionedLines.map(textForLine)
  const rawTextPreview = allLines.join('\n')
  if (rawTextPreview.trim().length < 30) {
    throw new Error('Não consegui extrair texto deste PDF. Ele pode ser uma digitalização em imagem; envie uma versão exportada diretamente pelo sistema do kartódromo.')
  }

  const kartPointRows: ParsedLapTimeRow[] = []
  let activeKartPointHeader: KartPointHeader | null = null
  let nextNcPosition = 1
  for (const line of positionedLines) {
    const detectedHeader = findKartPointHeader(line)
    if (detectedHeader) {
      activeKartPointHeader = detectedHeader
      continue
    }
    if (!activeKartPointHeader) continue
    const row = parseKartPointRow(line, activeKartPointHeader, nextNcPosition)
    if (!row) continue
    if (row.isClassified) {
      nextNcPosition = Math.max(nextNcPosition, row.position + 1)
    } else {
      row.position = nextNcPosition
      nextNcPosition += 1
    }
    kartPointRows.push(row)
  }

  let parsedRows = kartPointRows
  if (parsedRows.length === 0) {
    const normalizedText = normalizeText(rawTextPreview)
    const hasCategoryColumn = /\bCAT\.?\b/.test(normalizedText)
    const hasLapTimeHeaders = /\bT\.?\s*M\.?\s*V\.?\b/.test(normalizedText)
      || /\bT\.M\.V\b/.test(normalizedText)
      || /\bM\.V\.?\b/.test(normalizedText)

    if (!hasLapTimeHeaders || !/\bVLTS?\b/.test(normalizedText)) {
      throw new Error('O PDF tem texto, mas não reconheci o quadro de resultados. Este arquivo parece usar o relatório de baterias do LapTime/Kart Point; o leitor tentou identificar as colunas, mas não encontrou linhas completas.')
    }

    parsedRows = allLines
      .map(line => parseResultLine(line, hasCategoryColumn))
      .filter((row): row is ParsedLapTimeRow => row !== null)
  }

  const uniqueRows = new Map<string, ParsedLapTimeRow>()
  for (const row of parsedRows) {
    const key = row.kartNumber + ':' + row.position
    if (!uniqueRows.has(key)) uniqueRows.set(key, row)
  }

  if (uniqueRows.size === 0) {
    throw new Error('Encontrei os títulos do relatório, mas não consegui separar as linhas de pilotos e tempos. Verifique se o PDF foi exportado diretamente pelo LapTime.')
  }

  const reportTitle = allLines.find(line => /BATERIAS|RESULTADOS DE PROVAS|RESULTADO DE PROVA|RESULTADO FINAL/i.test(line))
    || allLines.find(line => /CAMPEONATO|KART|TOMADA DE TEMPO/i.test(line))
    || file.name.replace(/\.pdf$/i, '')

  return {
    reportTitle: reportTitle.slice(0, 180),
    sessionHint: getSessionHint(rawTextPreview),
    rows: [...uniqueRows.values()].sort((a, b) => a.position - b.position),
    pageCount: document.numPages,
    rawTextPreview: rawTextPreview.slice(0, 12000),
  }
}

export async function sha256File(file: File): Promise<string> {
  const data = await file.arrayBuffer()
  const digest = await window.crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
}
