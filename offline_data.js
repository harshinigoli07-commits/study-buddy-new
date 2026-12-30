// Compact offline knowledge & quiz fallback so Study Buddy works with zero internet.
window.STUDY_BUDDY_OFFLINE = {
  sampleProblems: [
    {
      subject: 'Mathematics',
      label: 'Quadratic Equation',
      prompt: 'Solve x² - 5x + 6 = 0 step by step'
    },
    {
      subject: 'Mathematics',
      label: 'Derivative Check',
      prompt: 'Find the derivative of 3x^2 + 5x - 2'
    },
    {
      subject: 'Physics',
      label: 'Ohm\'s Law Circuit',
      prompt: 'A 12 V battery is connected to a 4 Ω resistor. Find the current and power.'
    },
    {
      subject: 'Physics',
      label: 'Projectile Range',
      prompt: 'Explain why a projectile reaches maximum range at 45° launch angle.'
    },
    {
      subject: 'Chemistry',
      label: 'Balance Equation',
      prompt: 'Balance the chemical equation H2 + O2 -> H2O'
    },
    {
      subject: 'Chemistry',
      label: 'Mole Concept',
      prompt: 'How many moles are in 36 g of water (H2O)?'
    }
  ],
  quizzes: {
    Mathematics: [
      { question: 'If 3x + 5 = 20, what is x?', options: ['3', '5', '7', '15'], answer: 1, why: '3x = 15, so x = 5.' },
      { question: 'Discriminant Δ of x² − 6x + 9 = 0 is?', options: ['−36', '0', '18', '36'], answer: 1, why: 'Δ = (−6)² − 4(1)(9) = 0.' },
      { question: 'Hypotenuse of legs 6 cm and 8 cm?', options: ['9 cm', '10 cm', '12 cm', '14 cm'], answer: 1, why: '√(36 + 64) = √100 = 10 cm.' }
    ],
    Physics: [
      { question: '12 V across 4 Ω gives current:', options: ['0.33 A', '3 A', '8 A', '48 A'], answer: 1, why: 'I = V / R = 12 / 4 = 3 A.' },
      { question: 'Max range angle (no air drag):', options: ['30°', '45°', '60°', '90°'], answer: 1, why: 'sin(2θ) is largest when 2θ = 90°, so θ = 45°.' },
      { question: 'Net force on 3 kg accelerating at 4 m/s²:', options: ['0.75 N', '7 N', '12 N', '24 N'], answer: 2, why: 'F = m·a = 3 × 4 = 12 N.' }
    ],
    Chemistry: [
      { question: 'Balanced equation for water:', options: ['H₂ + O₂ → H₂O', '2H₂ + O₂ → 2H₂O', 'H₂ + 2O₂ → 2H₂O', '2H + O → H₂O'], answer: 1, why: '4 H and 2 O atoms on both sides.' },
      { question: 'pH of neutral water at 25°C:', options: ['0', '5', '7', '14'], answer: 2, why: 'pH 7 is neutral, <7 acidic, >7 basic.' },
      { question: 'Bond type in NaCl:', options: ['Covalent', 'Ionic', 'Metallic', 'Hydrogen'], answer: 1, why: 'Na transfers an electron to Cl forming Na⁺Cl⁻.' }
    ]
  },
  // Compact UI translations for all 6 supported languages
  i18n: {
    'en-IN': {
      langName: 'English',
      navTutor: 'AI Tutor',
      navQuiz: 'Practice Quiz',
      navLabs: 'Interactive Labs',
      navProgress: 'Progress & Board',
      navGuide: 'Study Guide',
      placeholder: 'Ask a Math, Physics, or Chemistry question… or snap a photo!',
      send: 'Ask Tutor',
      speak: 'Voice',
      readAloud: 'Listen',
      socratic: 'Hint Mode',
      stepByStep: 'Full Steps',
      quizTitle: 'Adaptive Practice Quiz',
      startQuiz: 'Generate Quiz',
      uploadPhoto: 'Upload Photo',
      cameraBtn: 'Camera'
    },
    'hi-IN': {
      langName: 'Hindi',
      navTutor: 'AI शिक्षक',
      navQuiz: 'अभ्यास क्विज़',
      navLabs: 'इंटरैक्टिव लैब',
      navProgress: 'प्रगति और लीडरबोर्ड',
      navGuide: 'अध्ययन गाइड',
      placeholder: 'गणित, भौतिकी या रसायन का प्रश्न पूछें… या फ़ोटो अपलोड करें!',
      send: 'पूछें',
      speak: 'बोलें',
      readAloud: 'सुनें',
      socratic: 'संकेत मोड',
      stepByStep: 'पूरे चरण',
      quizTitle: 'अनुकूल अभ्यास क्विज़',
      startQuiz: 'क्विज़ शुरू करें',
      uploadPhoto: 'फ़ोटो अपलोड',
      cameraBtn: 'कैमरा'
    },
    'te-IN': {
      langName: 'Telugu',
      navTutor: 'AI గురువు',
      navQuiz: 'ప్రాక్టీస్ క్విజ్',
      navLabs: 'ఇంటరాక్టివ్ ల్యాబ్',
      navProgress: 'పురోగతి & బోర్డ్',
      navGuide: 'స్టడీ గైడ్',
      placeholder: 'గణితం, భౌతికశాస్త్రం లేదా రసాయనశాస్త్ర ప్రశ్న అడగండి…',
      send: 'అడగండి',
      speak: 'మాట్లాడు',
      readAloud: 'వినండి',
      socratic: 'హింట్ మోడ్',
      stepByStep: 'పూర్తి స్టెప్స్',
      quizTitle: 'అనుకూల ప్రాక్టీస్ క్విజ్',
      startQuiz: 'క్విజ్ ప్రారంభించు',
      uploadPhoto: 'ఫోటో అప్‌లోడ్',
      cameraBtn: 'కెమెరా'
    },
    'ta-IN': {
      langName: 'Tamil',
      navTutor: 'AI ஆசிரியர்',
      navQuiz: 'பயிற்சி வினாடி',
      navLabs: 'ஆய்வகம்',
      navProgress: 'முன்னேற்றம்',
      navGuide: 'படிப்பு வழிகாட்டி',
      placeholder: 'கணிதம், இயற்பியல் அல்லது வேதியியல் கேள்வி கேளுங்கள்…',
      send: 'கேளுங்கள்',
      speak: 'பேசு',
      readAloud: 'கேள்',
      socratic: 'குறிப்பு முறை',
      stepByStep: 'முழு படிகள்',
      quizTitle: 'பயிற்சி வினாடி வினா',
      startQuiz: 'தொடங்கு',
      uploadPhoto: 'படம் பதிவேற்று',
      cameraBtn: 'கேமரா'
    },
    'es-ES': {
      langName: 'Spanish',
      navTutor: 'Tutor IA',
      navQuiz: 'Cuestionario',
      navLabs: 'Laboratorios',
      navProgress: 'Progreso y Tabla',
      navGuide: 'Guía de Estudio',
      placeholder: 'Haz una pregunta de Matemáticas, Física o Química…',
      send: 'Preguntar',
      speak: 'Voz',
      readAloud: 'Escuchar',
      socratic: 'Modo Pistas',
      stepByStep: 'Paso a Paso',
      quizTitle: 'Cuestionario Adaptativo',
      startQuiz: 'Crear Quiz',
      uploadPhoto: 'Subir Foto',
      cameraBtn: 'Cámara'
    },
    'fr-FR': {
      langName: 'French',
      navTutor: 'Tuteur IA',
      navQuiz: 'Quiz Pratique',
      navLabs: 'Labos Interactifs',
      navProgress: 'Progrès & Classement',
      navGuide: 'Guide d\'Étude',
      placeholder: 'Posez une question de Maths, Physique ou Chimie…',
      send: 'Demander',
      speak: 'Voix',
      readAloud: 'Écouter',
      socratic: 'Mode Indices',
      stepByStep: 'Étapes Complètes',
      quizTitle: 'Quiz Adaptatif',
      startQuiz: 'Lancer le Quiz',
      uploadPhoto: 'Importer Photo',
      cameraBtn: 'Caméra'
    }
  }
};
