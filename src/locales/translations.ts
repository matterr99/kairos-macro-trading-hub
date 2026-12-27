import { Language, ResearchArticle } from '../types';

export const RESEARCH_ARTICLES_ES: ResearchArticle[] = [
  {
    id: "lines-dont-move-capital",
    title: "Por qué el Análisis Macro Supera a los Gráficos Técnicos en el Trading",
    category: "Macro vs. Técnico",
    date: "Destacado del Mes",
    readTime: "Lectura de 6 min",
    featured: true,
    summary: "Cómo las tasas de interés, los bancos centrales y los grandes flujos de dinero mueven el mercado, y por qué operar solo con líneas e indicadores suele fallar.",
    contentSections: [
      {
        heading: "La Gran Ilusión de los Gráficos",
        paragraphs: [
          "En el trading minorista se repite la misma idea: que trazar soportes, patrones o cruces de medias móviles te dice hacia dónde irá el precio.",
          "La realidad es que un gráfico solo muestra lo que ya pasó. Una línea en la pantalla no crea oferta ni demanda; solo refleja las órdenes que ya ejecutaron los grandes participantes del mercado."
        ],
        callout: "LA VERDAD DIRECTA: Tu operación no falló porque trazaste mal una línea. Falló porque las líneas y los indicadores no tienen fuerza para mover el mercado."
      },
      {
        heading: "01. La Trampa de la Coincidencia: Por qué el Análisis Técnico Solo Falla",
        paragraphs: [
          "Si operas al 100% con análisis técnico, puedes ganar tres, cinco o diez operaciones seguidas. Pero eso no es una ventaja real a largo plazo: muchas veces es solo una buena racha.",
          "Operar solo con gráficos es como manejar de noche mirando únicamente el espejo retrovisor. Ves por dónde pasaste, pero no tienes idea de qué viene adelante.",
          "Cuando el precio parece 'respetar' tu soporte, casi siempre pasa en horas tranquilas con poco volumen. El precio rebotó porque en ese momento no había grandes órdenes entrando. En cuanto llega dinero grande por un dato o una noticia, ese soporte se rompe sin frenar."
        ]
      },
      {
        heading: "02. ¿Qué Mueve Realmente los Mercados? (Macro en Simple)",
        paragraphs: [
          "La macroeconomía suena a libro universitario, pero en la práctica es simplemente seguir hacia dónde va el dinero grande y por qué.",
          "Los grandes fondos y bancos no mueven miles de millones porque un RSI cruzó en un gráfico de 15 minutos. Mueven su capital por cuatro cosas concretas:"
        ],
        gridItems: [
          {
            title: "Tasas de Interés (El Precio del Dinero)",
            desc: "Las tasas son lo que cuesta pedir prestado. Cuando un banco central sube tasas, el dinero busca mejores rendimientos en esa moneda y en sus bonos. Cuando las baja, el dinero sale hacia activos de mayor riesgo."
          },
          {
            title: "Inflación y Rendimientos Reales",
            desc: "Rendimiento real = rendimiento del bono menos la inflación esperada. Las monedas con rendimientos reales más altos tienden a subir de forma sostenida frente a las que pagan menos."
          },
          {
            title: "Empleo y Actividad Económica",
            desc: "El desempleo y los datos de nóminas marcan el siguiente paso de los bancos centrales. Si el empleo sale fuerte, se retrasan los recortes de tasas y el mercado ajusta precios al instante."
          },
          {
            title: "Comercio y Geopolítica",
            desc: "Aranceles, sanciones, balanzas comerciales y precios de energía cambian los flujos entre países de una forma que ningún indicador técnico puede frenar."
          }
        ]
      },
      {
        heading: "03. Cómo Usarlo: El Mapa vs. el Sensor de Estacionamiento",
        paragraphs: [
          "¿Significa esto que el análisis técnico no sirve? No. Solo hay que usarlo para lo que realmente sirve:",
          "La macroeconomía y los bancos centrales son el MOTOR y el MAPA: te dicen QUÉ par operar, en QUÉ dirección va el dinero y POR QUÉ.",
          "El análisis técnico es solo el SENSOR DE ESTACIONAMIENTO: te ayuda a afinar la entrada, revisar el spread y ubicar bien tu stop loss."
        ],
        callout: "Regla clave: Nunca dejes que el sensor contradiga al mapa. Cuando la macro está clara, los gráficos dejan de parecer ruido."
      }
    ]
  },
  {
    id: "g10-rate-path-divergence",
    title: "Divergencia en el G10: Tasas del BCE frente a la Reserva Federal",
    category: "Política de Bancos Centrales",
    date: "Hace 2 días",
    readTime: "Lectura de 8 min",
    featured: false,
    summary: "La diferencia entre los bonos alemanes a 2 años y los del Tesoro de EE.UU. muestra una brecha cada vez mayor mientras el sector servicios europeo se frena y el empleo en EE.UU. aguanta."
  },
  {
    id: "yen-carry-mechanics",
    title: "Cómo Funciona el Carry Trade del Yen y Qué Pasa Cuando se Revierte",
    category: "Dinámica de Rendimiento y Carry",
    date: "Hace 2 semanas",
    readTime: "Lectura de 11 min",
    featured: false,
    summary: "Por qué pedir prestado en monedas de tasa baja impulsa los pares de riesgo del G10, y por qué un pico repentino de volatilidad provoca cierres rápidos en cadena."
  }
];

export interface Translations {
  nav: {
    console: string;
    research: string;
    academy: string;
    tools: string;
    langButton: string;
    langCode: string;
    themeLight: string;
    themeDark: string;
  };
  ticker: {
    status: string;
  };
  console: {
    badge: string;
    titleLine1: string;
    titleLine2: string;
    subtitle: string;
    launchCalendar: string;
    allTools: string;
    quoteTitle: string;
    quoteBold: string;
    quoteDesc: string;
    toolsTitleBadge: string;
    toolsTitle: string;
    toolsSubtitle: string;
    featuredResearchBadge: string;
    featuredResearchTitle: string;
    featuredResearchSubtitle: string;
    openDossier: string;
    consultationBadge: string;
    consultationTitle: string;
    consultationSubtitle: string;
    fieldEntity: string;
    fieldEmail: string;
    fieldSector: string;
    fieldDetails: string;
    btnSubmit: string;
    btnSubmitted: string;
  };
  research: {
    badge: string;
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    categories: {
      all: string;
      macroFx: string;
      centralBanks: string;
      crossAsset: string;
      sovereignDebt: string;
    };
    featuredBadge: string;
    featuredTitle: string;
    featuredSubtitle: string;
    openComplete: string;
    archiveBadge: string;
    archiveTitle: string;
    categoryLabel: string;
    readDossier: string;
    noResults: string;
    clearFilters: string;
  };
  academy: {
    badge: string;
    title: string;
    description: string;
  };
  tools: {
    badge: string;
    title: string;
    subtitle: string;
    subTabs: {
      all: string;
      quantDesk: string;
      pairChecklist: string;
      calendarFilter: string;
      weeklyScheme: string;
      currencyStrength: string;
      volatility: string;
      calculator: string;
      centralBanks: string;
      intermarket: string;
      consensus: string;
    };
    hubCard1Title: string;
    hubCard1Desc: string;
    hubCard1Btn: string;
    hubCard2Title: string;
    hubCard2Desc: string;
    hubCard2Btn: string;
    hubCard3Title: string;
    hubCard3Desc: string;
    hubCard3Btn: string;
    hubCard4Title: string;
    hubCard4Desc: string;
    hubCard4Btn: string;
    hubCard5Title: string;
    hubCard5Desc: string;
    hubCard5Btn: string;
    hubCard6Title: string;
    hubCard6Desc: string;
    hubCard6Btn: string;
  };
  footer: {
    brandDesc: string;
    navTitle: string;
    telemetryTitle: string;
    protocol: string;
    dataStatus: string;
    latency: string;
    copyright: string;
  };
}

export const TRANSLATIONS: Record<Language, Translations> = {
  en: {
    nav: {
      console: 'Home',
      research: 'Research',
      academy: 'Academy',
      tools: 'Trading Desk',
      langButton: '🇪🇸 Español',
      langCode: 'ES',
      themeLight: 'Light Mode',
      themeDark: 'Dark Mode',
    },
    ticker: {
      status: 'LIVE VALUATION FEED',
    },
    console: {
      badge: 'Kairos Macro Terminal',
      titleLine1: 'Trade the economy,',
      titleLine2: 'not the chart.',
      subtitle: 'Economic calendar, currency strength, volatility and risk tools for traders who follow the fundamentals.',
      launchCalendar: 'Open the calendar',
      allTools: 'All Trading Tools',
      quoteTitle: '"Chart setups don\'t fail because you drew lines wrong—they fail because ',
      quoteBold: "lines don't move financial markets.",
      quoteDesc: 'We focus on economic data, central bank policy, and where money is actually flowing. A real edge comes from understanding what moves markets, not drawing lines over old prices.',
      toolsTitleBadge: 'Tools',
      toolsTitle: 'Trading Tools',
      toolsSubtitle: 'Calendar filters, L.E. news planner, and currency valuation tools.',
      featuredResearchBadge: 'Research',
      featuredResearchTitle: 'Featured research',
      featuredResearchSubtitle: 'Clear macro notes explaining what is actually moving currencies and rates.',
      openDossier: 'Read full article',
      consultationBadge: 'Contact',
      consultationTitle: 'Macro Consultation Request',
      consultationSubtitle: 'Get in touch for custom access or macro research requests.',
      fieldEntity: 'Company / Name',
      fieldEmail: 'Work Email',
      fieldSector: 'Main Focus',
      fieldDetails: 'What are you looking for?',
      btnSubmit: 'Send Request →',
      btnSubmitted: '✓ Request Sent',
    },
    research: {
      badge: 'Research',
      title: 'Research',
      subtitle: 'Notes on central banks, money flows and macro divergence.',
      searchPlaceholder: 'Search articles...',
      categories: {
        all: 'All',
        macroFx: 'Macro & FX',
        centralBanks: 'Central Banks',
        crossAsset: 'Cross-Asset',
        sovereignDebt: 'Sovereign Debt',
      },
      featuredBadge: 'Featured',
      featuredTitle: 'Featured Article of the Month',
      featuredSubtitle: 'Why macro and central bank policy matter more than chart patterns.',
      openComplete: 'Read Full Article',
      archiveBadge: 'Articles',
      archiveTitle: 'All articles',
      categoryLabel: 'Category:',
      readDossier: 'Read Article',
      noResults: 'No articles match your search',
      clearFilters: 'Clear all filters',
    },
    academy: {
      badge: 'Coming Soon',
      title: 'Kairos Academy',
      description: 'This section is still being built. Lessons and guides will be added soon.',
    },
    tools: {
      badge: 'Tools',
      title: 'Trading tools',
      subtitle: 'Calendar filters, valuation models, L.E. news planner, and Quant Desk in one place.',
      subTabs: {
        all: 'Desk Hub',
        quantDesk: 'Quant Desk',
        pairChecklist: 'Pair Checklist',
        calendarFilter: 'P1 · Calendar',
        weeklyScheme: 'Weekly Scheme',
        currencyStrength: 'P3 · Valuation',
        volatility: 'Volatility Matrix',
        calculator: 'Risk Calculator',
        centralBanks: 'P5 · Central Banks',
        intermarket: 'P4 · Intermarket',
        consensus: 'L.E. Planner',
      },
      hubCard1Title: 'P1 · Economic Calendar',
      hubCard1Desc: 'Economic calendar with Excel import (.xlsx), Tier-1 G10 rules, weekly event matrix, and live divergence scanner.',
      hubCard1Btn: 'Open Calendar',
      hubCard2Title: 'P3 · Macro Valuation',
      hubCard2Desc: '28-pair fundamental valuation score with indicator overrides, net score matrix, and directional bias breakdown.',
      hubCard2Btn: 'Open Valuation',
      hubCard3Title: 'Volatility & Pip Value Matrix',
      hubCard3Desc: 'Daily pip range across 28 currency pairs, dollar value per standard lot, and volatility tiers.',
      hubCard3Btn: 'Open Volatility Matrix',
      hubCard4Title: 'Risk & Position Calculator',
      hubCard4Desc: 'Position size calculator based on your account currency, stop-loss distance, and risk percentage.',
      hubCard4Btn: 'Open Risk Calculator',
      hubCard5Title: 'P5 · G10 Central Banks',
      hubCard5Desc: 'Track swap-implied rate curves, meeting decisions, rate path projections, and policy tone.',
      hubCard5Btn: 'Open Central Banks',
      hubCard6Title: 'L.E. News Trading Planner',
      hubCard6Desc: 'Check forecast ranges, expectation filters, and how data prints came in vs. consensus.',
      hubCard6Btn: 'Open L.E. Planner',
    },
    footer: {
      brandDesc: 'Independent macro research and trading tools for tracking economic cycles, yields and money flows.',
      navTitle: 'Navigation',
      telemetryTitle: '// System Status',
      protocol: 'HTTPS ENCRYPTED',
      dataStatus: 'All systems online',
      latency: '24ms',
      copyright: 'Kairos Macro Terminal. All rights reserved.',
    }
  },
  es: {
    nav: {
      console: 'Inicio',
      research: 'Análisis',
      academy: 'Academia',
      tools: 'Mesa de Trading',
      langButton: '🇺🇸 English',
      langCode: 'EN',
      themeLight: 'Modo Claro',
      themeDark: 'Modo Oscuro',
    },
    ticker: {
      status: 'VALORACIÓN EN TIEMPO REAL',
    },
    console: {
      badge: 'Terminal Macro Kairos',
      titleLine1: 'Opera la economía,',
      titleLine2: 'no el gráfico.',
      subtitle: 'Calendario económico, fuerza de divisas, volatilidad y gestión de riesgo para traders que siguen los fundamentos.',
      launchCalendar: 'Abrir calendario',
      allTools: 'Todas las Herramientas',
      quoteTitle: '"Las operaciones no fallan porque dibujaste mal las líneas, fallan porque ',
      quoteBold: 'las líneas no mueven los mercados financieros.',
      quoteDesc: 'Nos enfocamos en datos económicos, bancos centrales y hacia dónde fluye el dinero. Una ventaja real viene de entender qué mueve el mercado, no de dibujar líneas sobre precios pasados.',
      toolsTitleBadge: 'Herramientas',
      toolsTitle: 'Herramientas de Trading',
      toolsSubtitle: 'Filtros de calendario, planificador L.E. y valoración de divisas.',
      featuredResearchBadge: 'Análisis',
      featuredResearchTitle: 'Artículo Destacado del Mes',
      featuredResearchSubtitle: 'Análisis claros sobre qué está moviendo realmente las divisas y las tasas.',
      openDossier: 'Leer artículo completo →',
      consultationBadge: 'Contacto',
      consultationTitle: 'Solicitud de Consulta Macro',
      consultationSubtitle: 'Escríbenos si buscas acceso personalizado o análisis macro a medida.',
      fieldEntity: 'Empresa / Nombre',
      fieldEmail: 'Correo Electrónico',
      fieldSector: 'Enfoque Principal',
      fieldDetails: '¿En qué te podemos ayudar?',
      btnSubmit: 'Enviar Solicitud →',
      btnSubmitted: '✓ Solicitud Enviada',
    },
    research: {
      badge: 'Análisis',
      title: 'Análisis',
      subtitle: 'Notas sobre bancos centrales, flujos de dinero y divergencia macro.',
      searchPlaceholder: 'Buscar artículos...',
      categories: {
        all: 'Todas',
        macroFx: 'Macro y Divisas',
        centralBanks: 'Bancos Centrales',
        crossAsset: 'Cross-Asset',
        sovereignDebt: 'Deuda Soberana',
      },
      featuredBadge: 'Destacado',
      featuredTitle: 'Artículo Destacado del Mes',
      featuredSubtitle: 'Por qué la macro y los bancos centrales pesan más que los patrones de gráficos.',
      openComplete: 'Leer Artículo Completo',
      archiveBadge: 'Artículos',
      archiveTitle: 'Todos los artículos',
      categoryLabel: 'Categoría:',
      readDossier: 'Leer Artículo',
      noResults: 'Ningún artículo coincide con tu búsqueda',
      clearFilters: 'Limpiar todos los filtros',
    },
    academy: {
      badge: 'Próximamente',
      title: 'Academia Kairos',
      description: 'Esta sección todavía está en construcción. Pronto agregaremos guías y material educativo.',
    },
    tools: {
      badge: 'Herramientas',
      title: 'Herramientas de trading',
      subtitle: 'Filtros de calendario, modelos de valoración, planificador L.E. y Quant Desk en un solo lugar.',
      subTabs: {
        all: 'Panel General',
        quantDesk: 'Quant Desk',
        pairChecklist: 'Checklist de Pares',
        calendarFilter: 'P1 · Calendario',
        weeklyScheme: 'Esquema Semanal',
        currencyStrength: 'P3 · Valoración',
        volatility: 'Matriz de Volatilidad',
        calculator: 'Calculadora de Riesgo',
        centralBanks: 'P5 · Bancos Centrales',
        intermarket: 'P4 · Intermercado',
        consensus: 'Planificador L.E.',
      },
      hubCard1Title: 'P1 · Calendario Económico',
      hubCard1Desc: 'Calendario económico con importación de Excel (.xlsx), reglas Core para divisas G10, matriz semanal de eventos y escáner de divergencias.',
      hubCard1Btn: 'Abrir Calendario',
      hubCard2Title: 'P3 · Valoración Macro',
      hubCard2Desc: 'Índice de valoración fundamental de 28 pares con edición manual de indicadores, matriz de puntuación neta y sesgo direccional.',
      hubCard2Btn: 'Abrir Valoración',
      hubCard3Title: 'Matriz de Volatilidad y Valor de Pip',
      hubCard3Desc: 'Rango diario en pips en 28 pares de divisas, valor en dólares por lote estándar y niveles de volatilidad.',
      hubCard3Btn: 'Abrir Matriz de Volatilidad',
      hubCard4Title: 'Calculadora de Riesgo y Lotaje',
      hubCard4Desc: 'Calcula el tamaño exacto de tu posición según la moneda de tu cuenta, tu stop loss y el riesgo por operación.',
      hubCard4Btn: 'Abrir Calculadora de Riesgo',
      hubCard5Title: 'P5 · Bancos Centrales G10',
      hubCard5Desc: 'Sigue curvas swap de tasas implícitas, decisiones de reuniones, proyecciones y tono de cada banco central.',
      hubCard5Btn: 'Abrir Bancos Centrales',
      hubCard6Title: 'Planificador de Noticias L.E.',
      hubCard6Desc: 'Revisa rangos de pronóstico, filtros de expectativas y cómo salieron los datos frente al consenso.',
      hubCard6Btn: 'Abrir Planificador L.E.',
    },
    footer: {
      brandDesc: 'Análisis macro independiente y herramientas de trading para seguir ciclos económicos, tasas y flujos de dinero.',
      navTitle: 'Navegación',
      telemetryTitle: '// Estado del Sistema',
      protocol: 'HTTPS CIFRADO',
      dataStatus: 'Todos los sistemas en línea',
      latency: '24ms',
      copyright: 'Terminal Macro Kairos. Todos los derechos reservados.',
    }
  }
};
