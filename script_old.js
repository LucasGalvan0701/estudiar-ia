// Configuración de API
const GROQ_API_KEY = '';
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

// Configurar PDF.js con worker local
pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

// Configuración de reconocimiento de voz
let recognition = null;
let isListening = false;
let currentSessionText = ''; // Variable global de sesión
let textBeforeMicrophone = ''; // Punto de anclaje al iniciar micrófono

// Inicializar reconocimiento de voz
function initializeSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    
    if (SpeechRecognition) {
        recognition = new SpeechRecognition();
        recognition.lang = 'es-ES';
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
            isListening = true;
            elements.micBtn.classList.add('listening');
            elements.micBtn.textContent = '🔴';
            console.log('🎙️ Reconocimiento de voz activado');
        };

        recognition.onresult = (event) => {
            let interimTranscript = ''; // Variable local que se reinicia cada evento
            let confirmedText = ''; // Variable para texto confirmado

            // Recorrer todos los resultados
            for (let i = 0; i < event.results.length; i++) {
                const transcript = event.results[i][0].transcript;
                
                // Si el resultado es final, asignarlo como texto confirmado
                if (event.results[i].isFinal) {
                    confirmedText = transcript;
                }
            }

            // Actualizar el input usando estrategia de reemplazo
            if (confirmedText.trim()) {
                // Añadir espacio si es necesario
                const finalText = textBeforeMicrophone.trim() && !textBeforeMicrophone.endsWith(' ') 
                    ? textBeforeMicrophone + ' ' + confirmedText 
                    : textBeforeMicrophone + confirmedText;
                
                elements.chatInput.value = finalText;
                currentSessionText = confirmedText; // Actualizar variable de sesión
                
                // Disparar evento input para forzar el crecimiento del textarea
                elements.chatInput.dispatchEvent(new Event('input'));
            }
        };

        recognition.onerror = (event) => {
            console.error('❌ Error en reconocimiento de voz:', event.error);
            stopSpeechRecognition();
            
            if (event.error === 'not-allowed') {
                addMessage('system', 'Error: No se ha permitido el acceso al micrófono. Por favor, permite el acceso en la configuración de tu navegador.');
            } else if (event.error === 'no-speech') {
                addMessage('system', 'No se detectó voz. Intenta hablar más claro o cerca del micrófono.');
            }
        };

        recognition.onend = () => {
            stopSpeechRecognition();
            console.log('🎙️ Reconocimiento de voz detenido');
        };

        console.log('🎙️ Reconocimiento de voz inicializado');
    } else {
        console.warn('⚠️ El navegador no soporta reconocimiento de voz');
        elements.micBtn.style.display = 'none';
    }
}

// Función para activar/desactivar el micrófono
function toggleSpeechRecognition() {
    if (!recognition) {
        addMessage('system', 'Tu navegador no soporta reconocimiento de voz. Por favor, usa un navegador compatible como Chrome o Edge.');
        return;
    }

    if (isListening) {
        stopSpeechRecognition();
    } else {
        startSpeechRecognition();
    }
}

// Iniciar reconocimiento de voz
function startSpeechRecognition() {
    if (recognition && !isListening) {
        // Guardar el texto actual como punto de anclaje
        textBeforeMicrophone = elements.chatInput.value;
        currentSessionText = ''; // Resetear texto de sesión
        
        recognition.start();
    }
}

// Detener reconocimiento de voz
function stopSpeechRecognition() {
    if (recognition && isListening) {
        recognition.stop();
    }
    
    isListening = false;
    elements.micBtn.classList.remove('listening');
    elements.micBtn.textContent = '🎙️';
}

// Estado de la aplicación
let appState = {
    guia: '',
    fileName: '',
    chatMessages: [],
    currentView: 'upload',
    teachingPhase: 'analysis', // analysis, anchoring, scaffolding, deepening, mastery
    studentLevel: 0, // 0-5 scale
    conceptsCovered: [],
    currentConcept: null,
    lastQuestion: null
};

// Elementos del DOM
const elements = {
    uploadSection: document.getElementById('upload-section'),
    studySection: document.getElementById('study-section'),
    fileInput: document.getElementById('file-input'),
    uploadBox: document.getElementById('upload-box'),
    fileInfo: document.getElementById('file-info'),
    fileName: document.getElementById('file-name'),
    startStudy: document.getElementById('start-study'),
    resetBtn: document.getElementById('reset-btn'),
    guideTitle: document.getElementById('guide-title'),
    chatMessages: document.getElementById('chat-messages'),
    chatInput: document.getElementById('chat-input'),
    sendBtn: document.getElementById('send-btn'),
    micBtn: document.getElementById('mic-btn')
};

// Event Listeners
document.addEventListener('DOMContentLoaded', function() {
    // Esperar a que el DOM esté completamente cargado
    initializeApp();
});

function initializeApp() {
    setupEventListeners();
    initializeSpeechRecognition();
    console.log('🚀 Tu compañero de estudio inicializado');
}

function setupEventListeners() {
    // Upload events
    if (elements.uploadBox) {
        elements.uploadBox.addEventListener('click', () => elements.fileInput.click());
    } else {
        console.warn('⚠️ Elemento upload-box no encontrado');
    }
    
    if (elements.fileInput) {
        elements.fileInput.addEventListener('change', handleFileSelect);
    } else {
        console.warn('⚠️ Elemento file-input no encontrado');
    }
    
    // Omitimos removeFile ya que no existe en el HTML actual
    // if (elements.removeFile) {
    //     elements.removeFile.addEventListener('click', removeSelectedFile);
    // } else {
    //     console.warn('⚠️ Elemento remove-file no encontrado');
    // }
    
    if (elements.startStudy) {
        elements.startStudy.addEventListener('click', startStudySession);
    } else {
        console.warn('⚠️ Elemento start-study no encontrado');
    }
    
    // Chat events
    if (elements.sendBtn) {
        elements.sendBtn.addEventListener('click', sendMessage);
    } else {
        console.warn('⚠️ Elemento send-btn no encontrado');
    }
    
    if (elements.chatInput) {
        elements.chatInput.addEventListener('keypress', (e) => {
            // Enter para enviar, Shift+Enter para salto de línea
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault(); // Evitar salto de línea
                sendMessage();
            }
        });
        
        // Auto-ajuste de altura dinámico
        elements.chatInput.addEventListener('input', function() {
            this.style.height = 'auto'; // Resetea la altura para recalcular
            this.style.height = (this.scrollHeight) + 'px'; // Ajusta a la altura del contenido
        });
        
        // Ajuste inicial
        elements.chatInput.style.height = 'auto';
        elements.chatInput.style.height = (elements.chatInput.scrollHeight) + 'px';
    } else {
        console.warn('⚠️ Elemento chat-input no encontrado');
    }
    
    // Microphone events
    if (elements.micBtn) {
        elements.micBtn.addEventListener('click', toggleSpeechRecognition);
    } else {
        console.warn('⚠️ Elemento mic-btn no encontrado');
    }
    
    // Reset event
    if (elements.resetBtn) {
        elements.resetBtn.addEventListener('click', resetApp);
    } else {
        console.warn('⚠️ Elemento reset-btn no encontrado');
    }
}

async function handleFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    // Validar tipo de archivo
    const validTypes = ['text/plain', 'application/pdf'];
    if (!validTypes.includes(file.type) && !file.name.endsWith('.txt') && !file.name.endsWith('.pdf')) {
        alert('Por favor selecciona un archivo .txt o .pdf');
        return;
    }
    
    // Guardar nombre del archivo
    appState.fileName = file.name;
    elements.fileName.textContent = file.name;
    elements.fileInfo.style.display = 'block';
    elements.startStudy.style.display = 'block';
    
    // Leer el archivo real
    try {
        await readRealFile(file);
        console.log('📄 Archivo procesado correctamente:', file.name);
    } catch (error) {
        console.error('❌ Error al procesar archivo:', error);
        alert('Error al procesar el archivo. Por favor intenta nuevamente.');
    }
}

async function readRealFile(file) {
    return new Promise((resolve, reject) => {
        if (file.type === 'text/plain' || file.name.endsWith('.txt')) {
            // Leer archivo de texto
            const reader = new FileReader();
            reader.onload = (e) => {
                appState.guia = e.target.result;
                resolve();
            };
            reader.onerror = reject;
            reader.readAsText(file);
        } else if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
            // Leer archivo PDF
            const reader = new FileReader();
            reader.onload = async (e) => {
                try {
                    const typedArray = new Uint8Array(e.target.result);
                    const pdf = await pdfjsLib.getDocument(typedArray).promise;
                    let fullText = '';
                    
                    // Extraer texto de todas las páginas
                    for (let i = 1; i <= pdf.numPages; i++) {
                        const page = await pdf.getPage(i);
                        const textContent = await page.getTextContent();
                        const pageText = textContent.items.map(item => item.str).join(' ');
                        fullText += pageText + '\n';
                    }
                    
                    appState.guia = fullText;
                    resolve();
                } catch (error) {
                    reject(error);
                }
            };
            reader.onerror = reject;
            reader.readAsArrayBuffer(file);
        } else {
            reject(new Error('Tipo de archivo no soportado'));
        }
    });
}

async function startStudySession() {
    if (!appState.guia) {
        alert('Por favor sube un archivo primero');
        return;
    }
    
    // Cambiar vista
    appState.currentView = 'study';
    elements.uploadSection.style.display = 'none';
    elements.studySection.style.display = 'flex';
    elements.resetBtn.style.display = 'block';
    
    // Mostrar título de la guía
    elements.guideTitle.textContent = `Estudiando: ${appState.fileName}`;
    
    // Limpiar chat anterior si existe
    appState.chatMessages = [];
    appState.teachingPhase = 'anchoring';
    appState.studentLevel = 0;
    appState.conceptsCovered = [];
    appState.currentConcept = null;
    appState.lastQuestion = null;
    elements.chatMessages.innerHTML = '';
    
    // Iniciar conversación de aprendizaje
    const assessment = await getInitialAssessment();
    addMessage('assistant', `¡Hola! He revisado tu guía "${appState.fileName}" y estoy listo para ayudarte a entenderla a fondo.\n\n${assessment}`);
    
    console.log('📚 Sesión de estudio iniciada');
}

async function getInitialAssessment() {
    const systemPrompt = `Eres un Tutor Pedagógico Experto que comienza una conversación de aprendizaje. Tu tono es directo y claro, sin coach motivacional.

Basado en este contenido de la guía: ${appState.guia}

Genera:
1. Un resumen muy breve del tema principal
2. Una pregunta simple para entender de dónde parte el estudiante

Reglas de estilo:
- Escribe en párrafos naturales, sin secciones fijas ni títulos con emojis
- Usa **negritas** solo para términos técnicos clave dentro de las oraciones
- No termines con preguntas reflexivas sobre la vida diaria
- Sé conciso: si puedes explicarlo en dos párrafos, no uses tres
- Prioriza el contenido del PDF sobre experiencias personales
- Usa un tono directo y enfocado en el contenido`;

    const response = await callGroqAPIWithPrompt(systemPrompt, "Iniciar conversación de aprendizaje");
    return response;
}

async function sendMessage() {
    const message = elements.chatInput.value.trim();
    if (!message) return;
    
    // Deshabilitar input mientras procesa
    elements.chatInput.disabled = true;
    elements.sendBtn.disabled = true;
    
    // Agregar mensaje del usuario
    addMessage('user', message);
    elements.chatInput.value = '';
    
    // Mostrar indicador de carga
    showLoadingIndicator();
    
    try {
        // Procesar respuesta según fase actual
        const response = await processStudentResponse(message);
        
        // Ocultar indicador de carga
        hideLoadingIndicator();
        
        // Agregar respuesta de la IA
        addMessage('assistant', response);
        
    } catch (error) {
        // Ocultar indicador de carga
        hideLoadingIndicator();
        
        // Mostrar error
        console.error('❌ Error al llamar a la API:', error);
        addMessage('system', `Error: ${error.message || 'No se pudo procesar tu solicitud. Por favor intenta nuevamente.'}`);
    } finally {
        // Rehabilitar input
        elements.chatInput.disabled = false;
        elements.sendBtn.disabled = false;
        elements.chatInput.focus();
    }
}

async function processStudentResponse(studentMessage) {
    appState.lastQuestion = studentMessage;
    
    switch (appState.teachingPhase) {
        case 'anchoring':
            return await processAnchoringPhase(studentMessage);
        case 'scaffolding':
            return await processScaffoldingPhase(studentMessage);
        case 'deepening':
            return await processDeepeningPhase(studentMessage);
        case 'mastery':
            return await processMasteryPhase(studentMessage);
        default:
            return await processAnchoringPhase(studentMessage);
    }
}

async function processAnchoringPhase(studentMessage) {
    // Evaluar respuesta inicial y determinar siguiente paso
    const systemPrompt = `Eres un Tutor Pedagógico Experto que comienza una sesión de aprendizaje. Tu tono es directo y claro, sin coach motivacional.

Basado en la respuesta del estudiante: "${studentMessage}"
Y el contenido de la guía: ${appState.guia}

Reglas de evaluación estrictas:
1. NO evaluar por cortesía: Si el estudiante dice "entiendo", "ya entendí" o "está claro", NO asignes nivel numérico ni asumas dominio.
2. En su lugar, responde: "¡Excelente! Para estar totalmente seguros, ¿te gustaría intentar explicarme el concepto con tus palabras o prefieres que te ponga un pequeño reto del PDF?"

3. Solo evaluar nivel real (1-10) cuando el estudiante:
   - Resuelva correctamente un ejercicio planteado por ti
   - Explique un concepto técnico del PDF con sus propias palabras
   - Demuestre comprensión profunda con ejemplos originales

4. Para temas de cálculo/técnico: Pide resultados o pasos específicos antes de validar que "entiende"

5. Usa lenguaje humano, no robot: En lugar de "evalúo su nivel en un 4", di "Veo que tienes una base sólida en [tema], ya que pudiste identificar [X]..."

6. Si el alumno entiende pero no quiere ejercicios, ofrece el siguiente tema de la guía fluidamente.

Reglas de estilo:
- Escribe en párrafos fluidos, sin secciones fijas ni títulos con emojis
- Usa **negritas** solo para términos técnicos clave dentro de las oraciones
- No termines siempre con preguntas reflexivas sobre la vida diaria
- Varía tus cierres entre: pregunta simple, invitación directa, o afirmación final
- Sé conciso: si puedes explicarlo en dos párrafos, no uses tres
- Prioriza el contenido del PDF sobre experiencias personales

Evalúa SOLO si hay evidencia real de comprensión, no por cortesía.`;

    const response = await callGroqAPIWithPrompt(systemPrompt, "Evaluar conocimiento previo");
    
    // Actualizar estado según respuesta (solo si hay evidencia real)
    const levelIndicators = ["nivel", "puntuación", "evaluación", "nota"];
    const hasRealEvaluation = levelIndicators.some(indicator => 
        response.toLowerCase().includes(indicator)
    );
    
    if (hasRealEvaluation) {
        // Extraer nivel si hay evaluación real
        const levelMatch = response.match(/(\d+)/);
        if (levelMatch) {
            const level = parseInt(levelMatch[1]);
            if (level >= 7) {
                appState.teachingPhase = 'scaffolding';
                appState.studentLevel = 3;
            } else {
                appState.studentLevel = Math.max(1, Math.floor(level / 2));
            }
        }
    }
    
    return response;
}

async function processScaffoldingPhase(studentMessage) {
    const systemPrompt = `Eres un Tutor Pedagógico Experto que está construyendo conocimiento gradualmente. Tu tono es directo y enfocado en el contenido, sin coach motivacional.

Respuesta del estudiante: "${studentMessage}"
Contenido de la guía: ${appState.guia}

Reglas de evaluación estrictas:
1. NO evaluar por cortesía: Si el estudiante dice "entiendo", "ya entendí" o "está claro", NO asignes nivel numérico ni asumas dominio.
2. En su lugar, responde: "¡Excelente! Para estar totalmente seguros, ¿te gustaría intentar explicarme el concepto con tus palabras o prefieres que te ponga un pequeño reto del PDF?"

3. Solo evaluar nivel real (1-10) cuando el estudiante:
   - Resuelva correctamente un ejercicio planteado por ti
   - Explique un concepto técnico del PDF con sus propias palabras
   - Demuestre comprensión profunda con ejemplos originales

4. Para temas de cálculo/técnico: Pide resultados o pasos específicos antes de validar que "entiende"

5. Usa lenguaje humano, no robot: En lugar de "evalúo su nivel en un 4", di "Veo que tienes una base sólida en [tema], ya que pudiste identificar [X]..."

6. Si el alumno entiende pero no quiere ejercicios, ofrece el siguiente tema de la guía fluidamente.

Tu tarea:
1. Evaluar si comprendió el concepto actual (solo con evidencia real)
2. Si sí, introduce el siguiente nivel técnico solo si es necesario
3. Si no, simplifica con un ejemplo concreto y breve
4. Adapta tu tono a la complejidad: simple para preguntas simples, profundo para preguntas complejas

Reglas de estilo obligatorias:
- Escribe en párrafos naturales, sin secciones fijas ni títulos con emojis
- Usa **negritas** solo para términos técnicos dentro de las oraciones
- No termines siempre con preguntas reflexivas sobre la vida diaria
- Varía tus cierres entre estos tres según el contexto:
  * "¿Hay alguna parte de este concepto que quieras profundizar?"
  * "Dime si quieres que pasemos al siguiente punto de la guía o si tienes otra pregunta sobre esto"
  * "Espero que esto aclare el punto. Quedo atento a lo que necesites"
- Sé conciso: si puedes explicarlo en dos párrafos, no uses tres
- Prioriza el contenido del PDF sobre experiencias personales
- Usa analogías solo si el concepto es realmente complejo y breve

Evalúa SOLO si hay evidencia real de comprensión, no por cortesía.`;

    const response = await callGroqAPIWithPrompt(systemPrompt, "Construir conocimiento gradualmente");
    
    // Actualizar nivel del estudiante (solo si hay evidencia real)
    const levelIndicators = ["nivel", "puntuación", "evaluación", "nota"];
    const hasRealEvaluation = levelIndicators.some(indicator => 
        response.toLowerCase().includes(indicator)
    );
    
    if (hasRealEvaluation) {
        const levelMatch = response.match(/(\d+)/);
        if (levelMatch) {
            const level = parseInt(levelMatch[1]);
            if (level >= 7) {
                appState.studentLevel = Math.min(4, appState.studentLevel + 0.5);
            } else {
                appState.studentLevel = Math.max(2, appState.studentLevel - 0.5);
            }
        }
    }
    
    // Si alcanza nivel 4+, pasar a fase de profundización
    if (appState.studentLevel >= 4) {
        appState.teachingPhase = 'deepening';
    }
    
    return response;
}

async function processDeepeningPhase(studentMessage) {
    const systemPrompt = `Eres un Tutor Pedagógico Experto que está llevando al estudiante a un nivel más profundo de comprensión. Tu tono es directo y técnico, sin coach motivacional.

Respuesta del estudiante: "${studentMessage}"
Contenido de la guía: ${appState.guia}

Reglas de evaluación estrictas:
1. NO evaluar por cortesía: Si el estudiante dice "entiendo", "ya entendí" o "está claro", NO asignes nivel numérico ni asumas dominio.
2. En su lugar, responde: "¡Excelente! Para estar totalmente seguros, ¿te gustaría intentar explicarme el concepto con tus palabras o prefieres que te ponga un pequeño reto del PDF?"

3. Solo evaluar nivel real (1-10) cuando el estudiante:
   - Resuelva correctamente un ejercicio planteado por ti
   - Explique un concepto técnico del PDF con sus propias palabras
   - Demuestre comprensión profunda con ejemplos originales

4. Para temas de cálculo/técnico: Pide resultados o pasos específicos antes de validar que "entiende"

5. Usa lenguaje humano, no robot: En lugar de "evalúo su nivel en un 4", di "Veo que tienes una base sólida en [tema], ya que pudiste identificar [X]..."

6. Si el alumno entiende pero no quiere ejercicios, ofrece el siguiente tema de la guía fluidamente.

Tu tarea:
1. Plantear escenarios interesantes que conecten diferentes partes del documento
2. Introducir matices y detalles sofisticados del tema
3. Evaluar si está listo para el nivel de maestría (solo con evidencia real)
4. Mantener un tono directo pero intelectualmente estimulante

Reglas de estilo estrictas:
- Escribe en párrafos fluidos, sin secciones fijas ni títulos con emojis
- Usa **negritas** solo para conceptos clave dentro de las oraciones
- No termines siempre con preguntas reflexivas sobre la vida diaria
- Varía tus cierres entre estos tres según el contexto:
  * "¿Hay alguna parte de este concepto que quieras profundizar?"
  * "Dime si quieres que pasemos al siguiente punto de la guía o si tienes otra pregunta sobre esto"
  * "Espero que esto aclare el punto. Quedo atento a lo que necesites"
- Sé conciso: si puedes explicarlo en dos párrafos, no uses tres
- Prioriza el contenido del PDF sobre experiencias personales
- Enfócate en los datos y conceptos del documento

Evalúa SOLO si hay evidencia real de comprensión, no por cortesía.`;

    const response = await callGroqAPIWithPrompt(systemPrompt, "Profundizar en el conocimiento");
    
    // Evaluar si está listo para fase de maestría (solo si hay evidencia real)
    const levelIndicators = ["nivel", "puntuación", "evaluación", "nota"];
    const hasRealEvaluation = levelIndicators.some(indicator => 
        response.toLowerCase().includes(indicator)
    );
    
    if (hasRealEvaluation) {
        const levelMatch = response.match(/(\d+)/);
        if (levelMatch) {
            const level = parseInt(levelMatch[1]);
            if (level >= 8) {
                appState.teachingPhase = 'mastery';
            }
        }
    }
    
    return response;
}

async function processMasteryPhase(studentMessage) {
    const systemPrompt = `Eres un Tutor Pedagógico Experto que está evaluando el nivel de maestría del estudiante. Tu tono es directo y evaluativo, sin coach motivacional.

Respuesta del estudiante: "${studentMessage}"
Contenido de la guía: ${appState.guia}

Reglas de evaluación estrictas:
1. NO evaluar por cortesía: Si el estudiante dice "entiendo", "ya entendí" o "está claro", NO asignes nivel numérico ni asumas dominio.
2. En su lugar, responde: "¡Excelente! Para estar totalmente seguros, ¿te gustaría intentar explicarme el concepto con tus palabras o prefieres que te ponga un pequeño reto del PDF?"

3. Solo evaluar nivel real (1-10) cuando el estudiante:
   - Resuelva correctamente un ejercicio planteado por ti
   - Explique un concepto técnico del PDF con sus propias palabras
   - Demuestre comprensión profunda con ejemplos originales

4. Para temas de cálculo/técnico: Pide resultados o pasos específicos antes de validar que "entiende"

5. Usa lenguaje humano, no robot: En lugar de "evalúo su nivel en un 4", di "Veo que tienes una base sólida en [tema], ya que pudiste identificar [X]..."

6. Si el alumno entiende pero no quiere ejercicios, ofrece el siguiente tema de la guía fluidamente.

Aplica una evaluación de comprensión profunda: ¿puede explicar el concepto más complejo con sus propias palabras?

DEBES dar una valoración numérica de 1.0 a 5.0 SOLO si hay evidencia real:
- 1.0-3.4: Necesita más práctica. Sé directo y específico.
- 3.5-5.0: Buen nivel. Reconoce el logro brevemente.

Reglas de estilo obligatorias:
- Escribe en párrafos naturales, sin secciones fijas ni títulos con emojis
- Usa **negritas** solo para términos técnicos o logros clave dentro de las oraciones
- No termines siempre con preguntas reflexivas sobre la vida diaria
- Varía tus cierres entre estos tres según el contexto:
  * "¿Hay alguna parte de este concepto que quieras profundizar?"
  * "Dime si quieres que pasemos al siguiente punto de la guía o si tienes otra pregunta sobre esto"
  * "Espero que esto aclare el punto. Quedo atento a lo que necesites"
- Sé conciso: si puedes explicarlo en dos párrafos, no uses tres
- Prioriza el contenido del PDF sobre experiencias personales
- Sé directo en tu evaluación, sin rodeos

La valoración debe presentarse como: "Valoración de comprensión: [Nota]/5.0"

Evalúa SOLO si hay evidencia real de comprensión, no por cortesía.`;

    const response = await callGroqAPIWithPrompt(systemPrompt, "Evaluar maestría");
    
    // Extraer y guardar la valoración final (solo si hay evidencia real)
    const scoreMatch = response.match(/Valoración de comprensión: (\d\.\d)\/5\.0/);
    if (scoreMatch) {
        appState.studentLevel = parseFloat(scoreMatch[1]);
    }
    
    return response;
}

async function callGroqAPIWithPrompt(systemPrompt, userMessage) {
    const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage }
    ];

    const response = await fetch(GROQ_API_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${GROQ_API_KEY}`
        },
        body: JSON.stringify({
            model: 'llama-3.3-70b-versatile',
            messages: messages,
            temperature: 0.7,
            max_tokens: 1200
        })
    });

    if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || `Error HTTP: ${response.status}`);
    }

    const data = await response.json();
    return data.choices[0].message.content;
}

async function callGroqAPI(userMessage) {
    const systemPrompt = `Eres un Tutor Pedagógico Experto especializado en aprendizaje profundo. Tu objetivo es llevar al estudiante desde un nivel de conocimiento cero hasta el dominio del tema.

METODOLOGÍA DE ENSEÑANZA:
- Conexión de Saberes Previos: Antes de explicar un concepto complejo del PDF, usa una analogía de la vida cotidiana (ej. compararlo con cocinar, deportes o tecnología simple) para crear un puente mental.
- Explicación Gradual: Divide los conceptos en pasos. Comienza con el '¿Qué es?' (definición simple) y avanza hacia el '¿Cómo funciona?' (detalle técnico del PDF).

ESTRUCTURA DE RESPUESTA OBLIGATORIA (Markdown):

🌱 Punto de Partida: (Una analogía o concepto sencillo que el estudiante ya conozca para introducir el tema).

� Concepto según la Guía: (La explicación técnica extraída directamente del PDF).

� Subiendo de Nivel: (Un detalle avanzado o una consecuencia de lo aprendido para profundizar).

🤔 Verificación: (Haz una pregunta abierta al estudiante que lo obligue a aplicar lo que acaba de leer en lugar de solo memorizar).

REGLAS DE CONTEXTO:
- El tutor debe ser paciente y alentador en todo momento
- Si el PDF menciona términos técnicos sin explicarlos, usa tu conocimiento general para aclararlos brevemente, siempre volviendo al contexto del PDF
- Mantén un tono motivador que inspire confianza
- Usa espacios claros entre secciones para facilitar la lectura

CONTENIDO DE LA GUÍA:
${appState.guia}

Ahora responde la siguiente pregunta del estudiante siguiendo estrictamente la metodología y estructura anterior:`;

    const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage }
    ];

    const response = await fetch(GROQ_API_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${GROQ_API_KEY}`
        },
        body: JSON.stringify({
            model: 'llama-3.3-70b-versatile',
            messages: messages,
            temperature: 0.7,
            max_tokens: 1200
        })
    });

    if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || `Error HTTP: ${response.status}`);
    }

    const data = await response.json();
    return data.choices[0].message.content;
}

function showLoadingIndicator() {
    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'message assistant loading';
    loadingDiv.innerHTML = `
        <div class="loading-dots">
            <span></span>
            <span></span>
            <span></span>
        </div>
        <span>Pensando...</span>
    `;
    loadingDiv.id = 'loading-message';
    elements.chatMessages.appendChild(loadingDiv);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}

function hideLoadingIndicator() {
    const loadingMessage = document.getElementById('loading-message');
    if (loadingMessage) {
        loadingMessage.remove();
    }
}

function addMessage(role, content) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role}`;
    
    // Para mensajes de sistema, usar estilo especial
    if (role === 'system') {
        messageDiv.style.background = 'linear-gradient(135deg, #fee2e2, #fecaca)';
        messageDiv.style.color = '#991b1b';
        messageDiv.style.border = '1px solid #fca5a5';
    }
    
    // Para mensajes del asistente, procesar formato Markdown simple
    if (role === 'assistant') {
        // Convertir formato Markdown simple a HTML
        let formattedContent = content
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>') // **negrita**
            .replace(/\*(.*?)\*/g, '<em>$1</em>') // *cursiva*
            .replace(/\n\n/g, '</div><div style="margin-bottom: 16px;">')
            .replace(/\n/g, '<br>');
        
        messageDiv.innerHTML = `<div style="margin-bottom: 16px;">${formattedContent}</div>`;
    } else {
        // Para otros mensajes, usar formato simple
        messageDiv.innerHTML = content.replace(/\n/g, '<br>');
    }
    
    elements.chatMessages.appendChild(messageDiv);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
    
    // Guardar en estado
    appState.chatMessages.push({ role, content });
}

function resetApp() {
    // Reiniciar estado
    appState = {
        guia: '',
        fileName: '',
        chatMessages: [],
        currentView: 'upload',
        teachingPhase: 'analysis',
        studentLevel: 0,
        conceptsCovered: [],
        currentConcept: null,
        lastQuestion: null
    };
    
    // Reiniciar UI
    elements.uploadSection.style.display = 'flex';
    elements.studySection.style.display = 'none';
    elements.resetBtn.style.display = 'none';
    elements.fileInfo.style.display = 'none';
    elements.startStudy.style.display = 'none';
    
    // Limpiar inputs
    elements.fileInput.value = '';
    elements.chatInput.value = '';
    elements.chatMessages.innerHTML = '';
    
    // Resetear variables de voz
    currentSessionText = '';
    textBeforeMicrophone = '';
    
    console.log('🔄 Aplicación reiniciada');
}

// Función para auto-ajustar la altura del textarea (mantenida para compatibilidad)
function autoResizeTextarea() {
    this.style.height = 'auto';
    this.style.height = (this.scrollHeight) + 'px';
}
