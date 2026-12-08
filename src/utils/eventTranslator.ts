import { Language } from '../types';

/**
 * Translates English economic calendar event titles into natural Spanish
 * when the site language is set to 'es'. Leaves already-Spanish titles intact.
 */

const EXACT_AND_PHRASE_REPLACEMENTS: Array<[RegExp, string]> = [
  // Central Banks & Policy
  [/\bFOMC Economic Projections\b/gi, 'Proyecciones Económicas del FOMC'],
  [/\bSummary of Economic Projections\b/gi, 'Resumen de Proyecciones Económicas'],
  [/\bFOMC Press Conference\b/gi, 'Rueda de Prensa del FOMC'],
  [/\bFOMC Meeting Minutes\b/gi, 'Actas de la Reunión del FOMC'],
  [/\bFOMC Statement\b/gi, 'Comunicado del FOMC'],
  [/\bECB Press Conference\b/gi, 'Rueda de Prensa del BCE'],
  [/\bECB Monetary Policy Statement\b/gi, 'Comunicado de Política Monetaria del BCE'],
  [/\bECB Interest Rate Decision\b/gi, 'Decisión de Tipos de Interés del BCE'],
  [/\bDeposit Facility Rate\b/gi, 'Tasa de Facilidad de Depósito'],
  [/\bBoE Interest Rate Decision\b/gi, 'Decisión de Tipos de Interés del BoE'],
  [/\bBOE Interest Rate Decision\b/gi, 'Decisión de Tipos de Interés del BoE'],
  [/\bMPC Official Bank Rate Votes\b/gi, 'Votos del MPC sobre Tasa Oficial'],
  [/\bMonetary Policy Summary\b/gi, 'Resumen de Política Monetaria'],
  [/\bMonetary Policy Statement\b/gi, 'Comunicado de Política Monetaria'],
  [/\bMonetary Policy Report\b/gi, 'Informe de Política Monetaria'],
  [/\bMonetary Policy Assessment\b/gi, 'Evaluación de Política Monetaria'],
  [/\bInterest Rate Decision\b/gi, 'Decisión de Tipos de Interés'],
  [/\bFed Interest Rate Decision\b/gi, 'Decisión de Tipos de Interés de la Fed'],
  [/\bRBA Interest Rate Decision\b/gi, 'Decisión de Tipos de Interés del RBA'],
  [/\bRBNZ Interest Rate Decision\b/gi, 'Decisión de Tipos de Interés del RBNZ'],
  [/\bBoC Interest Rate Decision\b/gi, 'Decisión de Tipos de Interés del BoC'],
  [/\bBoJ Interest Rate Decision\b/gi, 'Decisión de Tipos de Interés del BoJ'],
  [/\bSNB Interest Rate Decision\b/gi, 'Decisión de Tipos de Interés del SNB'],
  [/\bPBoC Loan Prime Rate\b/gi, 'Tasa Preferencial de Préstamos del PBoC'],
  [/\bLoan Prime Rate\b/gi, 'Tasa Preferencial de Préstamos'],
  [/\bRate Statement\b/gi, 'Comunicado de Tasas'],
  [/\bPress Conference\b/gi, 'Rueda de Prensa'],
  [/\bMeeting Minutes\b/gi, 'Actas de la Reunión'],
  [/\bSummary of Opinions\b/gi, 'Resumen de Opiniones'],
  [/\bSummary of Deliberations\b/gi, 'Resumen de Deliberaciones'],
  [/\bOutlook Report\b/gi, 'Informe de Perspectivas'],
  [/\bCash Rate\b/gi, 'Tasa de Efectivo'],
  [/\bOvernight Rate\b/gi, 'Tasa Overnight'],
  [/\bPolicy Rate\b/gi, 'Tasa de Política Monetaria'],
  [/\bBank Rate\b/gi, 'Tasa Bancaria'],
  [/\bAutumn Budget\b/gi, 'Presupuesto de Otoño'],
  [/\bSpring Statement\b/gi, 'Declaración de Primavera'],

  // Speakers
  [/\bFed Chair\b/gi, 'Presidente de la Fed'],
  [/\bECB President\b/gi, 'Presidenta del BCE'],
  [/\bBoE Gov(?:ernor)?\b/gi, 'Gobernador del BoE'],
  [/\bBoJ Gov(?:ernor)?\b/gi, 'Gobernador del BoJ'],
  [/\bBoC Gov(?:ernor)?\b/gi, 'Gobernador del BoC'],
  [/\bRBA Gov(?:ernor)?\b/gi, 'Gobernadora del RBA'],
  [/\bRBNZ Gov(?:ernor)?\b/gi, 'Gobernador del RBNZ'],
  [/\bSNB Chairman\b/gi, 'Presidente del SNB'],
  [/\bMPC Member\b/gi, 'Miembro del MPC'],
  [/\bFOMC Member\b/gi, 'Miembro del FOMC'],
  [/\bTestifies\b/gi, 'Testifica'],
  [/\bTestimony\b/gi, 'Testimonio'],
  [/\bSpeaks\b/gi, 'Habla'],
  [/\bSpeech\b/gi, 'Discurso'],

  // Inflation
  [/\bCore PCE Price Index\b/gi, 'Índice de Precios PCE Subyacente'],
  [/\bPCE Price Index\b/gi, 'Índice de Precios PCE'],
  [/\bCore Consumer Price Index\b/gi, 'IPC Subyacente'],
  [/\bConsumer Price Index\b/gi, 'Índice de Precios al Consumidor (IPC)'],
  [/\bTrimmed Mean CPI\b/gi, 'IPC Media Recortada'],
  [/\bWeighted Mean CPI\b/gi, 'IPC Media Ponderada'],
  [/\bMonthly CPI Indicator\b/gi, 'Indicador Mensual del IPC'],
  [/\bTokyo Core CPI\b/gi, 'IPC Subyacente de Tokio'],
  [/\bTokyo CPI\b/gi, 'IPC de Tokio'],
  [/\bNational Core CPI\b/gi, 'IPC Nacional Subyacente'],
  [/\bNational CPI\b/gi, 'IPC Nacional'],
  [/\bBoJ Core CPI\b/gi, 'IPC Subyacente del BoJ'],
  [/\bMedian CPI\b/gi, 'IPC Mediano'],
  [/\bCommon CPI\b/gi, 'IPC Común'],
  [/\bCore CPI\b/gi, 'IPC Subyacente'],
  [/\bCore HICP\b/gi, 'IPCA Subyacente'],
  [/\bHICP\b/g, 'IPCA'],
  [/\bCPI\b/g, 'IPC'],
  [/\bCore PPI\b/gi, 'IPP Subyacente'],
  [/\bProducer Price Index\b/gi, 'Índice de Precios al Productor (IPP)'],
  [/\bPPI\b/g, 'IPP'],
  [/\bFood Price Index\b/gi, 'Índice de Precios de Alimentos'],
  [/\bWage Price Index\b/gi, 'Índice de Precios Salariales'],
  [/\bInflation Expectations\b/gi, 'Expectativas de Inflación'],
  [/\bInflation Rate\b/gi, 'Tasa de Inflación'],
  [/\bGDT Price Index\b/gi, 'Índice de Precios GDT (Lácteos)'],

  // Employment & Labor
  [/\bADP Nonfarm Employment Change\b/gi, 'Cambio en el Empleo No Agrícola ADP'],
  [/\bNonfarm Payrolls\b/gi, 'Nóminas No Agrícolas (NFP)'],
  [/\bNon-Farm Payrolls\b/gi, 'Nóminas No Agrícolas (NFP)'],
  [/\bUnemployment Rate\b/gi, 'Tasa de Desempleo'],
  [/\bInitial Jobless Claims\b/gi, 'Solicitudes Iniciales de Desempleo'],
  [/\bContinuing Jobless Claims\b/gi, 'Solicitudes Continuas de Desempleo'],
  [/\bJobless Claims 4-Week Avg\.?\b/gi, 'Media 4 Semanas Solicitudes de Desempleo'],
  [/\bJOLTs Job Openings\b/gi, 'Ofertas de Empleo JOLTS'],
  [/\bJOLTS Job Openings\b/gi, 'Ofertas de Empleo JOLTS'],
  [/\bJob Openings\b/gi, 'Ofertas de Empleo'],
  [/\bAverage Hourly Earnings\b/gi, 'Ingresos Medios por Hora'],
  [/\bAverage Earnings Index\b/gi, 'Índice de Ingresos Medios'],
  [/\bAverage Earnings\b/gi, 'Ingresos Medios'],
  [/\bLabor Cash Earnings\b/gi, 'Ingresos Salariales en Efectivo'],
  [/\bCash Earnings\b/gi, 'Ingresos en Efectivo'],
  [/\bNet Change in Employment\b/gi, 'Variación Neta del Empleo'],
  [/\bEmployment Change\b/gi, 'Variación del Empleo'],
  [/\bEmployment Cost Index\b/gi, 'Índice de Costos Laborales'],
  [/\bClaimant Count Change\b/gi, 'Cambio en Solicitudes de Subsidio'],
  [/\bLabour Productivity\b/gi, 'Productividad Laboral'],
  [/\bLabor Productivity\b/gi, 'Productividad Laboral'],
  [/\bWage Growth\b/gi, 'Crecimiento Salarial'],

  // Growth, Consumption & Trade
  [/\bAtlanta Fed GDPNow\b/gi, 'GDPNow de la Fed de Atlanta'],
  [/\bMonthly GDP\b/gi, 'PIB Mensual'],
  [/\bCore Retail Sales\b/gi, 'Ventas Minoristas Subyacentes'],
  [/\bReal Retail Sales\b/gi, 'Ventas Minoristas Reales'],
  [/\bRetail Sales\b/gi, 'Ventas Minoristas'],
  [/\bPersonal Spending\b/gi, 'Gasto Personal'],
  [/\bPersonal Income\b/gi, 'Ingreso Personal'],
  [/\bOverall Household Spending\b/gi, 'Gasto Total de los Hogares'],
  [/\bHousehold Spending\b/gi, 'Gasto de los Hogares'],
  [/\bGoods Trade Balance\b/gi, 'Balanza Comercial de Bienes'],
  [/\bAdjusted Trade Balance\b/gi, 'Balanza Comercial Ajustada'],
  [/\bTrade Balance\b/gi, 'Balanza Comercial'],
  [/\bIndustrial Production\b/gi, 'Producción Industrial'],
  [/\bManufacturing Production\b/gi, 'Producción Manufacturera'],
  [/\bBuilding Permits\b/gi, 'Permisos de Construcción'],
  [/\bCrude Oil Inventories\b/gi, 'Inventarios de Petróleo Crudo'],
  [/\bTotal Social Financing\b/gi, 'Financiamiento Social Total'],
  [/\bNew Yuan Loans\b/gi, 'Nuevos Préstamos en Yuanes'],
  [/\bElectronic Card Retail Sales\b/gi, 'Ventas Minoristas con Tarjeta Electrónica'],
  [/\bGDP\b/g, 'PIB'],

  // PMIs & Sentiment
  [/\bISM Manufacturing PMI\b/gi, 'PMI Manufacturero del ISM'],
  [/\bISM Manufacturing Prices\b/gi, 'Precios Manufactureros del ISM'],
  [/\bISM Manufacturing Employment\b/gi, 'Empleo Manufacturero del ISM'],
  [/\bISM Non-Manufacturing PMI\b/gi, 'PMI No Manufacturero del ISM'],
  [/\bISM Non-Manufacturing Prices\b/gi, 'Precios No Manufactureros del ISM'],
  [/\bISM Non-Manufacturing Employment\b/gi, 'Empleo No Manufacturero del ISM'],
  [/\bISM Services PMI\b/gi, 'PMI de Servicios del ISM'],
  [/\bS&P Global Manufacturing PMI\b/gi, 'PMI Manufacturero S&P Global'],
  [/\bS&P Global Services PMI\b/gi, 'PMI de Servicios S&P Global'],
  [/\bHCOB Eurozone Manufacturing PMI\b/gi, 'PMI Manufacturero Zona Euro HCOB'],
  [/\bHCOB Euro Zone Manufacturing PMI\b/gi, 'PMI Manufacturero Zona Euro HCOB'],
  [/\bHCOB Eurozone Services PMI\b/gi, 'PMI de Servicios Zona Euro HCOB'],
  [/\bHCOB Euro Zone Services PMI\b/gi, 'PMI de Servicios Zona Euro HCOB'],
  [/\bGerman Manufacturing PMI\b/gi, 'PMI Manufacturero de Alemania'],
  [/\bGerman Services PMI\b/gi, 'PMI de Servicios de Alemania'],
  [/\bGerman Ifo Business Climate\b/gi, 'Clima Empresarial Ifo de Alemania'],
  [/\bIfo Business Climate\b/gi, 'Clima Empresarial Ifo'],
  [/\bZEW Economic Sentiment\b/gi, 'Sentimiento Económico ZEW'],
  [/\bCB Consumer Confidence\b/gi, 'Confianza del Consumidor del CB'],
  [/\bMichigan Consumer Sentiment\b/gi, 'Sentimiento del Consumidor de Michigan'],
  [/\bConsumer Confidence\b/gi, 'Confianza del Consumidor'],
  [/\bConsumer Sentiment\b/gi, 'Sentimiento del Consumidor'],
  [/\bNAB Business Confidence\b/gi, 'Confianza Empresarial NAB'],
  [/\bANZ Business Confidence\b/gi, 'Confianza Empresarial ANZ'],
  [/\bBusiness Confidence\b/gi, 'Confianza Empresarial'],
  [/\bWestpac Consumer Sentiment\b/gi, 'Sentimiento del Consumidor Westpac'],
  [/\bKOF Economic Barometer\b/gi, 'Barómetro Económico KOF'],
  [/\bIvey PMI\b/gi, 'PMI Ivey'],
  [/\bCaixin Manufacturing PMI\b/gi, 'PMI Manufacturero Caixin'],
  [/\bManufacturing PMI\b/gi, 'PMI Manufacturero'],
  [/\bServices PMI\b/gi, 'PMI de Servicios'],
  [/\bNon-Manufacturing PMI\b/gi, 'PMI No Manufacturero'],

  // Country / Region adjectives
  [/\bEurozone\b/gi, 'Zona Euro'],
  [/\bEuro Zone\b/gi, 'Zona Euro'],
  [/\bGerman\b/gi, 'Alemán'],
  [/\bGermany\b/gi, 'Alemania'],
  [/\bUK\b/g, 'Reino Unido'],
  [/\bJapan\b/gi, 'Japón'],
  [/\bSwiss\b/gi, 'Suiza'],
  [/\bExports\b/gi, 'Exportaciones'],
  [/\bImports\b/gi, 'Importaciones'],

  // Period & Release Qualifiers
  [/\(MoM\)/gi, '(Mensual)'],
  [/\(YoY\)/gi, '(Anual)'],
  [/\(QoQ\)/gi, '(Trimestral)'],
  [/\(Prelim\)/gi, '(Preliminar)'],
  [/\(Preliminary\)/gi, '(Preliminar)'],
  [/\(Flash\)/gi, '(Preliminar)'],
  [/\(Revised\)/gi, '(Revisado)'],
  [/\bPrelim\b/gi, 'Preliminar'],
  [/\bFlash\b/gi, 'Preliminar'],
  [/\bRevised\b/gi, 'Revisado'],
  [/\bAll Day\b/gi, 'Todo el Día'],
  [/\bTentative\b/gi, 'Tentativo'],

  // Months inside parentheses e.g. (Jan), (Apr), (Aug), (Dec)
  [/\(Jan\)/gi, '(Ene)'],
  [/\(Apr\)/gi, '(Abr)'],
  [/\(Aug\)/gi, '(Ago)'],
  [/\(Dec\)/gi, '(Dic)'],
  [/\(January\)/gi, '(Enero)'],
  [/\(February\)/gi, '(Febrero)'],
  [/\(March\)/gi, '(Marzo)'],
  [/\(April\)/gi, '(Abril)'],
  [/\(May\)/gi, '(Mayo)'],
  [/\(June\)/gi, '(Junio)'],
  [/\(July\)/gi, '(Julio)'],
  [/\(August\)/gi, '(Agosto)'],
  [/\(September\)/gi, '(Septiembre)'],
  [/\(October\)/gi, '(Octubre)'],
  [/\(November\)/gi, '(Noviembre)'],
  [/\(December\)/gi, '(Diciembre)'],
];

export function translateMacroEvent(title: string, language: Language = 'en'): string {
  if (!title || language !== 'es') return title;
  let result = title;
  for (const [pattern, replacement] of EXACT_AND_PHRASE_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

export function translateDaySubtitle(subtitle: string, language: Language = 'en'): string {
  if (!subtitle || language !== 'es') return subtitle;
  return subtitle
    .replace(/\bJanuary\b/gi, 'Enero')
    .replace(/\bFebruary\b/gi, 'Febrero')
    .replace(/\bMarch\b/gi, 'Marzo')
    .replace(/\bApril\b/gi, 'Abril')
    .replace(/\bMay\b/gi, 'Mayo')
    .replace(/\bJune\b/gi, 'Junio')
    .replace(/\bJuly\b/gi, 'Julio')
    .replace(/\bAugust\b/gi, 'Agosto')
    .replace(/\bSeptember\b/gi, 'Septiembre')
    .replace(/\bOctober\b/gi, 'Octubre')
    .replace(/\bNovember\b/gi, 'Noviembre')
    .replace(/\bDecember\b/gi, 'Diciembre')
    .replace(/\bJan\b/gi, 'Ene')
    .replace(/\bApr\b/gi, 'Abr')
    .replace(/\bAug\b/gi, 'Ago')
    .replace(/\bDec\b/gi, 'Dic');
}
