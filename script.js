/* --- CONFIG & STATE --- */

// Configuración de API
const GROQ_API_KEY = '';
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const CURRENT_MODEL = 'mixtral-8x7b-32768'; // Modelo centralizado

// Configurar PDF.js con worker local
pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

// Estado Centralizado (AppState)
const AppState = {
    // Estado original de la aplicación
    guia: '',
    fileName: '',
    chatMessages: [],
    currentView: 'upload',
    teachingPhase: 'analysis', // analysis, anchoring, scaffolding, deepening, mastery
    studentLevel: 0, // 0-5 scale
    conceptsCovered: [],
    currentConcept: null,
    lastQuestion: null,
    
    // Estado del reconocimiento de voz (migrado de variables sueltas)
    speech: {
        recognition: null,
        isListening: false,
        currentSessionText: '',
        textBeforeMicrophone: ''
    }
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
    feedbackBtn: document.getElementById('feedback-btn'),
    guideTitle: document.getElementById('guide-title'),
    chatMessages: document.getElementById('chat-messages'),
    chatInput: document.getElementById('chat-input'),
    sendBtn: document.getElementById('send-btn'),
    micBtn: document.getElementById('mic-btn')
};

// Inicializar reconocimiento de voz
function initializeSpeechRecognition() {
    try {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        
        if (SpeechRecognition) {
            AppState.speech.recognition = new SpeechRecognition();
            AppState.speech.recognition.lang = 'es-ES';
            AppState.speech.recognition.continuous = false;
            AppState.speech.recognition.interimResults = true;
            AppState.speech.recognition.maxAlternatives = 1;

            AppState.speech.recognition.onstart = () => {
                AppState.speech.isListening = true;
                elements.micBtn.classList.add('listening');
                elements.micBtn.textContent = '🔴';
                console.log('🎙️ Reconocimiento de voz activado');
            };

            AppState.speech.recognition.onresult = (event) => {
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
                    const finalText = AppState.speech.textBeforeMicrophone.trim() && !AppState.speech.textBeforeMicrophone.endsWith(' ') 
                        ? AppState.speech.textBeforeMicrophone + ' ' + confirmedText 
                        : AppState.speech.textBeforeMicrophone + confirmedText;
                    
                    elements.chatInput.value = finalText;
                    AppState.speech.currentSessionText = confirmedText; // Actualizar variable de sesión
                    
                    // Disparar evento input para forzar el crecimiento del textarea
                    elements.chatInput.dispatchEvent(new Event('input'));
                }
            };

            AppState.speech.recognition.onerror = (event) => {
                console.error('❌ Error en reconocimiento de voz:', event.error);
                stopSpeechRecognition();
                
                if (event.error === 'not-allowed') {
                    addMessage('system', 'Error: No se ha permitido el acceso al micrófono. Por favor, permite el acceso en la configuración de tu navegador.');
                } else if (event.error === 'no-speech') {
                    addMessage('system', 'No se detectó voz. Intenta hablar más claro o cerca del micrófono.');
                }
            };

            AppState.speech.recognition.onend = () => {
                stopSpeechRecognition();
                console.log('🎙️ Reconocimiento de voz detenido');
            };

            console.log('🎙️ Reconocimiento de voz inicializado');
        } else {
            console.warn('⚠️ El navegador no soporta reconocimiento de voz');
            elements.micBtn.style.display = 'none';
        }
    } catch (error) {
        console.warn('⚠️ Error al inicializar reconocimiento de voz:', error);
        // No detener la aplicación si el micrófono falla
    }
}

// Función para activar/desactivar el micrófono
function toggleSpeechRecognition() {
    if (!AppState.speech.recognition) {
        addMessage('system', 'Tu navegador no soporta reconocimiento de voz. Por favor, usa un navegador compatible como Chrome o Edge.');
        return;
    }

    if (AppState.speech.isListening) {
        stopSpeechRecognition();
    } else {
        startSpeechRecognition();
    }
}

// Iniciar reconocimiento de voz
function startSpeechRecognition() {
    try {
        if (AppState.speech.recognition && !AppState.speech.isListening) {
            // Guardar el texto actual como punto de anclaje
            AppState.speech.textBeforeMicrophone = elements.chatInput.value;
            AppState.speech.currentSessionText = ''; // Resetear texto de sesión
            
            AppState.speech.recognition.start();
        }
    } catch (error) {
        console.warn('⚠️ Error al iniciar reconocimiento de voz:', error);
        // No detener la aplicación si falla el inicio
    }
}

// Detener reconocimiento de voz
function stopSpeechRecognition() {
    try {
        if (AppState.speech.recognition && AppState.speech.isListening) {
            AppState.speech.recognition.stop();
        }
        
        AppState.speech.isListening = false;
        elements.micBtn.classList.remove('listening');
        elements.micBtn.textContent = '🎙️';
    } catch (error) {
        console.warn('⚠️ Error al detener reconocimiento de voz:', error);
        // No detener la aplicación si falla la detención
    }
}

/* --- UI & DOM HELPERS --- */

// Función para auto-ajustar la altura del textarea (mantenida para compatibilidad)
function autoResizeTextarea() {
    try {
        this.style.height = 'auto';
        this.style.height = (this.scrollHeight) + 'px';
    } catch (error) {
        console.warn('⚠️ Error al ajustar textarea:', error);
        // No detener la aplicación si falla el ajuste
    }
}

/* --- EVENT LISTENERS --- */

// Estado de la aplicación (migrado a AppState)
let appState = AppState;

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
    try {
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
            
            // Auto-ajuste de altura para textarea
            elements.chatInput.addEventListener('input', function() {
                try {
                    this.style.height = 'auto'; // Resetear altura
                    this.style.height = this.scrollHeight + 'px'; // Ajustar a contenido
                } catch (error) {
                    console.warn('⚠️ Error al ajustar altura del textarea:', error);
                }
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
        
        // Feedback event
        if (elements.feedbackBtn) {
            elements.feedbackBtn.addEventListener('click', handleFeedback);
        } else {
            console.warn('⚠️ Elemento feedback-btn no encontrado');
        }
    } catch (error) {
        console.error('❌ Error al configurar event listeners:', error);
        // No detener la aplicación si falla la configuración de eventos
    }
}

async function handleFileSelect(event) {
    try {
        const file = event.target.files[0];
        if (!file) return;
        
        // Validar tipo de archivo
        const validTypes = ['text/plain', 'application/pdf'];
        if (!validTypes.includes(file.type) && !file.name.endsWith('.txt') && !file.name.endsWith('.pdf')) {
            alert('Por favor selecciona un archivo .txt o .pdf');
            return;
        }
        
        // Validar tamaño
        if (file.size > 10 * 1024 * 1024) {
            alert('El archivo es demasiado grande. Máximo 10MB.');
            return;
        }
        
        // Mostrar información del archivo
        elements.fileName.textContent = file.name;
        elements.fileInfo.style.display = 'block';
        elements.startStudy.style.display = 'block';
        
        // Procesar archivo
        if (file.type === 'text/plain' || file.name.endsWith('.txt')) {
            await processTextFile(file);
        } else {
            await processPDFFile(file);
        }
    } catch (error) {
        console.error('❌ Error al procesar archivo:', error);
        alert('Error al procesar el archivo. Por favor intenta nuevamente.');
    }
}

// PDF Service - Extracción de texto con manejo de errores
async function readRealFile(file) {
    return new Promise((resolve, reject) => {
        try {
            if (file.type === 'text/plain' || file.name.endsWith('.txt')) {
                // Leer archivo de texto
                const reader = new FileReader();
                reader.onload = (e) => {
                    AppState.guia = e.target.result;
                    AppState.fileName = file.name; // Guardar nombre del archivo
                    resolve();
                };
                reader.onerror = () => reject(new Error('Error al leer archivo de texto'));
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
                        
                        AppState.guia = fullText;
                        AppState.fileName = file.name; // Guardar nombre del archivo
                        resolve();
                    } catch (error) {
                        reject(new Error('Error al procesar PDF: ' + error.message));
                    }
                };
                reader.onerror = () => reject(new Error('Error al leer archivo PDF'));
                reader.readAsArrayBuffer(file);
            } else {
                reject(new Error('Tipo de archivo no soportado'));
            }
        } catch (error) {
            reject(error);
        }
    });
}

// PDF Service - Procesamiento de archivos de texto
async function processTextFile(file) {
    try {
        await readRealFile(file);
        console.log('📄 Archivo de texto procesado correctamente');
    } catch (error) {
        console.error('❌ Error al procesar archivo de texto:', error);
        alert('Error al procesar el archivo de texto. Por favor intenta nuevamente.');
    }
}

// PDF Service - Procesamiento de archivos PDF
async function processPDFFile(file) {
    try {
        await readRealFile(file);
        console.log('📄 Archivo PDF procesado correctamente');
    } catch (error) {
        console.error('❌ Error al procesar archivo PDF:', error);
        alert('Error al procesar el archivo PDF. Por favor intenta nuevamente.');
    }
}

// AI Service - Llamada a API Groq con manejo de errores y reintentos
async function callGroqAPIWithPrompt(systemPrompt, userMessage, retryCount = 0) {
    try {
        // Verificar que haya contenido en AppState.guia
        if (!AppState.guia || AppState.guia.trim() === '') {
            throw new Error('No hay contenido de guía disponible para procesar');
        }

        // Verificación de Longitud - Limitar contenido extenso
        let processedSystemPrompt = systemPrompt;
        if (AppState.guia.length > 2000) {
            const guiaResumida = AppState.guia.substring(0, 2000) + '...';
            processedSystemPrompt = systemPrompt.replace(AppState.guia, guiaResumida);
        }

        const messages = [
            {
                role: "system",
                content: processedSystemPrompt
            },
            {
                role: "user",
                content: userMessage
            }
        ];

        const response = await fetch(GROQ_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${GROQ_API_KEY}`
            },
            body: JSON.stringify({
                model: CURRENT_MODEL,
                messages: messages,
                max_tokens: 1024,
                temperature: 0.7
            })
        });

        if (!response.ok) {
            if (response.status === 429 && retryCount < 2) {
                // Manejo de Reintentos - Esperar 2 segundos
                console.log(`⏳ Error 429 - Reintentando en 2 segundos (intento ${retryCount + 1}/2)`);
                await new Promise(resolve => setTimeout(resolve, 2000));
                return await callGroqAPIWithPrompt(systemPrompt, userMessage, retryCount + 1);
            }
            throw new Error(`Error HTTP: ${response.status}`);
        }

        const data = await response.json();
        
        if (!data.choices || !data.choices[0] || !data.choices[0].message) {
            throw new Error('Respuesta inválida de la API');
        }

        return data.choices[0].message.content;
    } catch (error) {
        console.error('❌ Error en llamada a Groq API:', error);
        
        // Manejo amigable de errores según el tipo
        if (error.message.includes('No hay contenido de guía')) {
            return 'Por favor sube un archivo de estudio antes de comenzar.';
        } else if (error.message.includes('HTTP') && error.message.includes('429')) {
            return 'El servicio está muy ocupado. Por favor espera unos segundos e intenta nuevamente.';
        } else if (error.message.includes('HTTP')) {
            return 'Error de conexión. Por favor verifica tu internet e intenta nuevamente.';
        } else if (error.message.includes('API')) {
            return 'El servicio de IA no está disponible temporalmente. Por favor intenta en unos minutos.';
        } else {
            return 'Ocurrió un error inesperado. Por favor intenta nuevamente.';
        }
    }
}

// UI Engine - Iniciar sesión de estudio
async function startStudySession() {
    try {
        if (!AppState.guia) {
            alert('Por favor sube un archivo primero');
            return;
        }
        
        // Cambiar vista
        AppState.currentView = 'study';
        elements.uploadSection.style.display = 'none';
        elements.studySection.style.display = 'flex';
        // El reset-btn está dentro del study-section, se muestra automáticamente
        
        // Mostrar título de la guía
        elements.guideTitle.textContent = `Estudiando: ${AppState.fileName}`;
        
        // Limpiar chat anterior si existe
        AppState.chatMessages = [];
        AppState.teachingPhase = 'anchoring';
        AppState.studentLevel = 0;
        AppState.conceptsCovered = [];
        AppState.currentConcept = null;
        AppState.lastQuestion = null;
        elements.chatMessages.innerHTML = '';
        
        // Iniciar conversación de aprendizaje
        const assessment = await getInitialAssessment();
        addMessage('assistant', `¡Hola! He revisado tu guía "${AppState.fileName}" y estoy listo para ayudarte a entenderla a fondo.\n\n${assessment}`);
        
    } catch (error) {
        console.error('❌ Error al iniciar sesión de estudio:', error);
        alert('Error al iniciar la sesión de estudio. Por favor intenta nuevamente.');
    }
}

// AI Service - Evaluación inicial
async function getInitialAssessment() {
    try {
        const systemPrompt = `Eres un Tutor Pedagógico Experto que comienza una conversación de aprendizaje. Tu tono es directo y claro, sin coach motivacional.

Basado en este contenido de la guía: ${AppState.guia}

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
    } catch (error) {
        console.error('❌ Error en evaluación inicial:', error);
        return 'Error al generar evaluación inicial. Por favor intenta nuevamente.';
    }
}

// UI Engine - Enviar mensaje con manejo de errores
async function sendMessage() {
    try {
        const message = elements.chatInput.value.trim();
        if (!message) return;
        
        // Deshabilitar input mientras procesa
        elements.chatInput.disabled = true;
        elements.sendBtn.disabled = true;
        
        // Agregar mensaje del usuario
        addMessage('user', message);
        
        // Limpiar textarea y resetear altura
        elements.chatInput.value = '';
        elements.chatInput.style.height = 'auto';
        elements.chatInput.style.height = (elements.chatInput.scrollHeight) + 'px';
        
        // Mostrar indicador de carga
        showLoadingIndicator();
        
        try {
            // Procesar respuesta según fase actual
            const response = await processStudentResponse(message);
            
            // Agregar respuesta de la IA
            addMessage('assistant', response);
            
        } catch (error) {
            console.error('❌ Error al procesar respuesta:', error);
            addMessage('system', 'Error al procesar tu mensaje. Por favor intenta nuevamente.');
        } finally {
            // Ocultar indicador de carga
            hideLoadingIndicator();
            
            // Rehabilitar input
            elements.chatInput.disabled = false;
            elements.sendBtn.disabled = false;
            
            // Enfocar input para siguiente mensaje
            elements.chatInput.focus();
        }
    } catch (error) {
        console.error('❌ Error al enviar mensaje:', error);
        
        // Rehabilitar inputs en caso de error
        elements.chatInput.disabled = false;
        elements.sendBtn.disabled = false;
        hideLoadingIndicator();
    }
}

// AI Service - Procesar respuesta del estudiante
async function processStudentResponse(studentMessage) {
    try {
        AppState.lastQuestion = studentMessage;
        
        switch (AppState.teachingPhase) {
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
    } catch (error) {
        console.error('❌ Error al procesar respuesta del estudiante:', error);
        return 'Error al procesar tu respuesta. Por favor intenta nuevamente.';
    }
}

async function processAnchoringPhase(studentMessage) {
    // Evaluar respuesta inicial y determinar siguiente paso
    const systemPrompt = `Eres un Tutor Pedagógico Experto que comienza una sesión de aprendizaje. Tu tono es directo y claro, sin coach motivacional.

Basado en la respuesta del estudiante: "${studentMessage}"
Y el contenido de la guía: ${AppState.guia}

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
                AppState.teachingPhase = 'scaffolding';
                AppState.studentLevel = 3;
            } else {
                AppState.studentLevel = Math.max(1, Math.floor(level / 2));
            }
        }
    }
    
    return response;
}

async function processScaffoldingPhase(studentMessage) {
    const systemPrompt = `Eres un Tutor Pedagógico Experto que está construyendo conocimiento gradualmente. Tu tono es directo y enfocado en el contenido, sin coach motivacional.

Respuesta del estudiante: "${studentMessage}"
Contenido de la guía: ${AppState.guia}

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
                AppState.studentLevel = Math.min(4, AppState.studentLevel + 0.5);
            } else {
                AppState.studentLevel = Math.max(2, AppState.studentLevel - 0.5);
            }
        }
    }
    
    // Si alcanza nivel 4+, pasar a fase de profundización
    if (AppState.studentLevel >= 4) {
        AppState.teachingPhase = 'deepening';
    }
    
    return response;
}

async function processDeepeningPhase(studentMessage) {
    const systemPrompt = `Eres un Tutor Pedagógico Experto que está llevando al estudiante a un nivel más profundo de comprensión. Tu tono es directo y técnico, sin coach motivacional.

Respuesta del estudiante: "${studentMessage}"
Contenido de la guía: ${AppState.guia}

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
                AppState.teachingPhase = 'mastery';
            }
        }
    }
    
    return response;
}

async function processMasteryPhase(studentMessage) {
    const systemPrompt = `Eres un Tutor Pedagógico Experto que está evaluando el nivel de maestría del estudiante. Tu tono es directo y evaluativo, sin coach motivacional.

Respuesta del estudiante: "${studentMessage}"
Contenido de la guía: ${AppState.guia}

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
        AppState.studentLevel = parseFloat(scoreMatch[1]);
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
            model: CURRENT_MODEL,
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
            model: CURRENT_MODEL,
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
    AppState.chatMessages.push({ role, content });
}

// UI Engine - Manejar feedback
function handleFeedback() {
    try {
        alert('¡Gracias por tu feedback! Estamos trabajando en ello.');
        console.log('📝 Feedback recibido del usuario');
        
        // TODO: Aquí puedes agregar el enlace a Google Forms cuando lo definas
        // window.open('https://forms.google.com/your-form-url', '_blank');
    } catch (error) {
        console.error('❌ Error al manejar feedback:', error);
    }
}

// UI Engine - Reset de aplicación con manejo de errores
function resetApp() {
    try {
        // Reiniciar estado
        Object.assign(AppState, {
            guia: '',
            fileName: '',
            chatMessages: [],
            currentView: 'upload',
            teachingPhase: 'analysis',
            studentLevel: 0,
            conceptsCovered: [],
            currentConcept: null,
            lastQuestion: null,
            speech: {
                recognition: null,
                isListening: false,
                currentSessionText: '',
                textBeforeMicrophone: ''
            }
        });
        
        // Reiniciar UI
        elements.uploadSection.style.display = 'flex';
        elements.studySection.style.display = 'none';
        // El reset-btn está dentro del study-section, se oculta automáticamente
        elements.fileInfo.style.display = 'none';
        elements.startStudy.style.display = 'none';
        
        // Limpiar inputs
        elements.fileInput.value = '';
        elements.chatInput.value = '';
        elements.chatMessages.innerHTML = '';
        
        console.log('🔄 Aplicación reiniciada');
    } catch (error) {
        console.error('❌ Error al reiniciar aplicación:', error);
        // Forzar reinicio básico si falla
        location.reload();
    }
}

// Función para auto-ajustar la altura del textarea (mantenida para compatibilidad)
function autoResizeTextarea() {
    this.style.height = 'auto';
    this.style.height = (this.scrollHeight) + 'px';
}
