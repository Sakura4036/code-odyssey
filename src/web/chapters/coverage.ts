import { formatCoverage, type Totals } from '../../analysis/facts.js'

export function lineRate({ lineCoverage }: Totals) {
  return lineCoverage?.eligible ? '行数覆盖率 ' + formatCoverage(lineCoverage) : ''
}

export function lineNote(data: Totals) {
  const rate = lineRate(data)
  if (!rate) return
  return rate + '，' + (data.lineCoverage?.known ? '仅统计已核实的非合并提交' : '暂无已核实的增删行数')
}
