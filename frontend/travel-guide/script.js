console.log("SANCHARA SCRIPT LOADED");

// =============================================
// 1. CHAT ELEMENTS AND CONFIGURATION
// =============================================

const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatMessages = document.getElementById("chat-messages");

const API_URL = `${window.location.protocol}//${window.location.hostname}:5000/api`;

let conversationId = sessionStorage.getItem(
    "sanchara_conversation_id"
);

// =============================================
// 2. MY TRIP DATA
// =============================================

let myTrip = [];

try {
    myTrip = JSON.parse(
        localStorage.getItem("sanchara_my_trip") || "[]"
    );

    if (!Array.isArray(myTrip)) myTrip = [];
} catch (error) {
    console.error("Could not load saved trip:", error);
    myTrip = [];
}

// =============================================
// 3. FORMAT GEMINI RESPONSES
// =============================================

function escapeHTML(text) {
    return String(text).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function formatBotMessage(message) {
    const lines = escapeHTML(message).split("\n");

    let html = "";
    let paragraph = [];
    let listType = null;

    function closeList() {
        if (listType) {
            html += listType === "ol" ? "</ol>" : "</ul>";
            listType = null;
        }
    }

    function flushParagraph() {
        if (paragraph.length) {
            const content = paragraph.join(" ")
                .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
                .replace(/\*(.*?)\*/g, "<em>$1</em>");

            html += `<p>${content}</p>`;
            paragraph = [];
        }
    }

    for (const line of lines) {
        const trimmed = line.trim();

        if (!trimmed) {
            flushParagraph();
            closeList();
            continue;
        }

        const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);

        if (heading) {
            flushParagraph();
            closeList();

            const level = heading[1].length;
            const content = heading[2]
                .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");

            html += `<h${level}>${content}</h${level}>`;
            continue;
        }

        const bullet = trimmed.match(/^[-*]\s+(.+)$/);

        if (bullet) {
            flushParagraph();

            if (listType !== "ul") {
                closeList();
                html += "<ul>";
                listType = "ul";
            }

            const content = bullet[1]
                .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");

            html += `<li>${content}</li>`;
            continue;
        }

        const numbered = trimmed.match(/^\d+[.)]\s+(.+)$/);

        if (numbered) {
            flushParagraph();

            if (listType !== "ol") {
                closeList();
                html += "<ol>";
                listType = "ol";
            }

            const content = numbered[1]
                .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");

            html += `<li>${content}</li>`;
            continue;
        }

        closeList();
        paragraph.push(trimmed);
    }

    flushParagraph();
    closeList();

    return html;
}

// =============================================
// 4. DISPLAY CHAT MESSAGES
// =============================================

function displayMessage(message, sender) {
    if (!chatMessages) return;

    const messageElement = document.createElement("div");
    messageElement.classList.add("chat-message", sender);

    if (sender === "bot-message") {
        messageElement.innerHTML = formatBotMessage(message || "");
    } else {
        messageElement.textContent = message || "";
    }

    chatMessages.appendChild(messageElement);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// =============================================
// 5. ENSURE CONVERSATION EXISTS
// =============================================

async function ensureConversation() {
    if (conversationId) {
        return conversationId;
    }

    const response = await fetch(`${API_URL}/new-conversation`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.error || "Could not start a conversation"
        );
    }

    conversationId = data.conversation_id;

    sessionStorage.setItem(
        "sanchara_conversation_id",
        conversationId
    );

    return conversationId;
}

// =============================================
// 6. MY TRIP CONTEXT FOR GEMINI
// =============================================

function getMyTripContext() {
    if (myTrip.length === 0) return "";

    const destinations = myTrip.map((place, index) => {
        return `${index + 1}. ${place.name} - ${place.category || "destination"}`;
    }).join("\n");

    return `

USER'S SAVED MY TRIP DESTINATIONS:

${destinations}

When the user asks for an itinerary or travel plan,
use these saved destinations.

Include all saved destinations unless the user asks otherwise.
Suggest a sensible visiting order.
Explain what the user can do at each destination.
Do not invent opening hours, fares or live travel information.
`;
}

// =============================================
// 7. CHAT FORM SUBMISSION
// =============================================

if (chatForm) {
    chatForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        const userMessage = chatInput.value.trim();

        if (!userMessage) return;

        displayMessage(userMessage, "user-message");

        chatInput.value = "";

        const loadingMessage = document.createElement("div");
        loadingMessage.classList.add("chat-message", "bot-message");
        loadingMessage.textContent = "SANCHARA is thinking...";

        chatMessages.appendChild(loadingMessage);
        chatMessages.scrollTop = chatMessages.scrollHeight;

        try {
            await ensureConversation();

            const messageForAI =
                userMessage + getMyTripContext();

            const response = await fetch(`${API_URL}/chat`, {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    message: messageForAI,
                    conversation_id: conversationId
                })
            });

            const data = await response.json();

            loadingMessage.remove();

            if (!response.ok) {
                throw new Error(
                    data.error || "Something went wrong"
                );
            }

            if (data.conversation_id) {
                conversationId = data.conversation_id;

                sessionStorage.setItem(
                    "sanchara_conversation_id",
                    conversationId
                );
            }

            displayMessage(data.reply, "bot-message");

        } catch (error) {
            loadingMessage.remove();

            console.error("Chat error:", error);

            displayMessage(
                "I'm having trouble connecting right now. Please try again!",
                "bot-message"
            );
        }
    });
}

// =============================================
// 8. NEW CONVERSATION
// =============================================

async function startNewConversation() {
    try {
        const response = await fetch(
            `${API_URL}/new-conversation`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                }
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.error || "Could not start a new conversation"
            );
        }

        conversationId = data.conversation_id;

        sessionStorage.setItem(
            "sanchara_conversation_id",
            conversationId
        );

        if (chatMessages) {
            chatMessages.innerHTML = "";
        }

        displayMessage(
            "Hello! I'm SANCHARA. Where would you like to explore in Bengaluru?",
            "bot-message"
        );

    } catch (error) {
        console.error("New conversation error:", error);
        alert("Unable to start a new conversation. Please try again.");
    }
}

const newChatButton = document.getElementById("new-chat-button");

if (newChatButton) {
    newChatButton.addEventListener("click", startNewConversation);
}

// =============================================
// 9. MY TRIP ELEMENTS
// =============================================

const tripDestinationsContainer =
    document.getElementById("trip-destinations");

const tripCountElement =
    document.getElementById("trip-count");

const emptyTripMessage =
    document.getElementById("empty-trip-message");

// =============================================
// 10. SAVE MY TRIP
// =============================================

function saveMyTrip() {
    localStorage.setItem(
        "sanchara_my_trip",
        JSON.stringify(myTrip)
    );
}

// =============================================
// 11. REFRESH ADD TO TRIP BUTTONS
// =============================================

function refreshTripButtons() {
    document.querySelectorAll(".add-to-trip").forEach(button => {
        const card = button.closest(".destination-card");
        const name = card?.querySelector("h3")?.textContent.trim();

        const alreadyAdded = myTrip.some(
            place => place.name === name
        );

        button.classList.toggle("is-added", alreadyAdded);
        button.textContent = alreadyAdded ? "Added ✓" : "Add to Trip";
        button.disabled = alreadyAdded;
    });
}

// =============================================
// 12. RENDER MY TRIP
// =============================================

function renderMyTrip() {
    if (!tripDestinationsContainer) return;

    tripDestinationsContainer.innerHTML = "";

    if (tripCountElement) {
        tripCountElement.textContent = myTrip.length;
    }

    if (emptyTripMessage) {
        emptyTripMessage.style.display =
            myTrip.length === 0 ? "block" : "none";
    }

    myTrip.forEach(function(destination, index) {
        const card = document.createElement("div");
        card.classList.add("trip-destination-card");

        const info = document.createElement("div");
        info.classList.add("trip-destination-info");

        const icon = document.createElement("div");
        icon.classList.add("trip-destination-icon");
        icon.textContent = destination.icon || "📍";

        const details = document.createElement("div");

        const heading = document.createElement("h3");
        heading.textContent = destination.name;

        const category = document.createElement("p");
        category.textContent =
            destination.category || "Bengaluru Destination";

        details.append(heading, category);
        info.append(icon, details);

        const removeButton = document.createElement("button");
        removeButton.classList.add("remove-trip-destination");
        removeButton.textContent = "Remove";

        removeButton.addEventListener("click", function() {
            myTrip.splice(index, 1);

            saveMyTrip();
            renderMyTrip();
            renderJourneyStops();
            refreshTripButtons();
        });

        card.append(info, removeButton);
        tripDestinationsContainer.appendChild(card);
    });
}

// =============================================
// 13. ADD DESTINATION TO MY TRIP
// =============================================

function addDestinationToMyTrip(name, description, category) {
    const alreadyExists = myTrip.some(
        destination => destination.name === name
    );

    if (alreadyExists) return;

    let icon = "📍";

    if (category === "food") icon = "🍽️";
    else if (category === "cafe") icon = "☕";
    else if (category === "shopping") icon = "🛍️";
    else if (category === "nature") icon = "🌳";
    else if (category === "heritage") icon = "🏛️";

    myTrip.push({
        name,
        description,
        category,
        icon
    });

    saveMyTrip();
    renderMyTrip();
    renderJourneyStops();
    refreshTripButtons();
}

// =============================================
// 14. CLEAR TRIP
// =============================================

const clearTripButton = document.getElementById("clear-trip");

if (clearTripButton) {
    clearTripButton.addEventListener("click", function() {
        if (myTrip.length === 0) {
            alert("Your trip is already empty!");
            return;
        }

        if (!confirm("Are you sure you want to clear your entire trip?")) {
            return;
        }

        myTrip = [];

        saveMyTrip();
        renderMyTrip();
        renderJourneyStops();
        refreshTripButtons();
    });
}

// =============================================
// 15. VIEW TRIP ON MAP
// =============================================

const viewTripMapButton = document.getElementById("view-trip-map");

if (viewTripMapButton) {
    viewTripMapButton.addEventListener("click", function() {
        const mapSection = document.querySelector(".map-section");

        if (mapSection) {
            mapSection.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });
        }

        setTimeout(() => {
            if (window.sancharaLatestJourney &&
                typeof window.showSancharaJourneyOnMap === "function") {

                window.showSancharaJourneyOnMap(
                    window.sancharaLatestJourney
                );

            } else {
                alert("Please calculate your journey first.");
            }
        }, 500);
    });
}

// =============================================
// 16. ADD TO TRIP BUTTON EVENTS
// =============================================

document.querySelectorAll(".add-to-trip").forEach(button => {
    button.addEventListener("click", function() {
        const card = button.closest(".destination-card");

        if (!card) return;

        const name = card.querySelector("h3")?.textContent.trim();
        const description = card.querySelector("p")?.textContent.trim();

        if (!name) return;

        if (myTrip.some(place => place.name === name)) {
            return;
        }

        const categoryElement =
            card.querySelector(".destination-category");

        const category = categoryElement
            ? categoryElement.textContent.trim().toLowerCase()
            : "destination";

        addDestinationToMyTrip(name, description, category);

        displayMessage(
            `${name} has been added to your trip!`,
            "bot-message"
        );
    });
});

/* =============================================
   RENDER SAVED JOURNEY STOPS
   WITH INDIVIDUAL REMOVE BUTTON
============================================= */

function renderJourneyStops() {
    const list = document.getElementById("journey-stop-list");
    const count = document.getElementById("journey-destination-count");

    if (!list || !count) return;

    list.innerHTML = "";
    count.textContent = `${myTrip.length} destinations added`;

    if (myTrip.length === 0) {
        list.textContent = "Add destinations above to start planning.";
        return;
    }

    myTrip.forEach((destination, index) => {

        const stop = document.createElement("div");
        stop.className = "journey-stop-item";

        // Destination number
        const number = document.createElement("span");
        number.className = "journey-stop-number";
        number.textContent = index + 1;

        // Destination details
        const details = document.createElement("div");
        details.className = "journey-stop-details";

        const name = document.createElement("strong");
        name.textContent = destination.name;

        const category = document.createElement("small");
        category.textContent = destination.category || "Destination";

        details.append(name, category);

        // Individual remove button
        const removeButton = document.createElement("button");
        removeButton.className = "remove-journey-stop";
        removeButton.textContent = "✕ Remove";
        removeButton.type = "button";
        removeButton.title = `Remove ${destination.name}`;

        removeButton.addEventListener("click", function () {

            const confirmRemove = confirm(
                `Remove ${destination.name} from your trip?`
            );

            if (!confirmRemove) return;

            // Remove only the selected destination
            myTrip.splice(index, 1);

            // Save updated trip
            saveMyTrip();

            // Refresh destination cards and buttons
            renderMyTrip();
            renderJourneyStops();
            refreshTripButtons();

            // Clear old journey results because itinerary changed
            const results = document.getElementById("journey-results");
            if (results) results.innerHTML = "";

        });

        stop.append(number, details, removeButton);
        list.appendChild(stop);
    });
}

// =============================================
// 18. FIND JOURNEY - MULTIMODAL API
// =============================================

const journeyButton = document.getElementById("find-journey-btn");

const destinationCoordinates = {
    "bangalore palace": [12.9987, 77.5920],
    "cubbon park": [12.9763, 77.5929],
    "iskcon temple": [13.0108, 77.5511],
    "isckon temple": [13.0108, 77.5511],
    "mg road": [12.9756, 77.6067],
    "national gallery of modern art": [12.9847, 77.5897],
    "central tiffin room": [13.0038, 77.5701],
    "vidyarthi bhavan": [12.9432, 77.5681],
    "mtr": [12.9568, 77.5997],
    "rameshwaram cafe": [12.9430, 77.6220],
    "meghana foods": [12.9344, 77.6113],
    "nagarjuna": [12.9654, 77.6010],
    "truffles": [12.9352, 77.6145],
    "corner house": [12.9698, 77.6030],
    "dyu art cafe": [12.9349, 77.6140],
    "third wave coffee": [12.9710, 77.6010],
    "matteo coffee": [12.9756, 77.6061],
    "commercial street": [12.9825, 77.6080],
    "brigade road": [12.9716, 77.6065],
    "ub city": [12.9719, 77.5967],
    "orion mall": [13.0118, 77.5550],
    "phoenix marketcity": [12.9970, 77.6960],
    "lalbagh botanical garden": [12.9507, 77.5848],
    "ulsoor lake": [12.9817, 77.6190],
    "sankey tank": [13.0081, 77.5712],
    "vidhana soudha": [12.9796, 77.5906],
    "tipu sultan's summer palace": [12.9591, 77.5738]
};

function escapeJourneyHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// Holds coordinates when the user chooses GPS.
let selectedOriginCoordinates = null;

// Search a typed home address or locality.
async function getLocationCoordinates(place) {
    const query = String(place || "").trim();

    if (!query) {
        throw new Error("Enter your home address or starting area.");
    }

    const searchText = `${query}, Bengaluru, Karnataka, India`;

    const url =
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(searchText)}`;

    const response = await fetch(url, {
        headers: {
            "Accept": "application/json"
        },
        signal: AbortSignal.timeout(12000)
    });

    if (!response.ok) {
        throw new Error("Address search is temporarily unavailable.");
    }

    const locations = await response.json();

    if (!locations.length) {
        throw new Error(
            "We couldn't find that address. Try your street, apartment name or nearby landmark, or use GPS."
        );
    }

    return {
        lat: Number(locations[0].lat),
        lng: Number(locations[0].lon)
    };
}

// Get the user's current GPS coordinates.
function getCurrentGPSLocation() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
            reject(new Error("This browser does not support GPS location."));
            return;
        }

        navigator.geolocation.getCurrentPosition(
            position => resolve({
                lat: position.coords.latitude,
                lng: position.coords.longitude
            }),
            error => {
                const messages = {
                    1: "Location permission was denied. Allow location access in your browser.",
                    2: "Your current location could not be detected. Try again or enter your address.",
                    3: "GPS request timed out. Try again or enter your address."
                };

                reject(
                    new Error(
                        messages[error.code] ||
                        "Could not get your GPS location."
                    )
                );
            },
            {
                enableHighAccuracy: true,
                timeout: 15000,
                maximumAge: 60000
            }
        );
    });
}

// Add GPS and typed-address controls without editing the HTML manually.
function ensureOriginControls() {
    const originInput = document.getElementById("journey-origin");

    if (!originInput || document.getElementById("use-current-location")) {
        return;
    }

    const wrapper = document.createElement("div");

    wrapper.style.cssText =
        "display:flex;gap:10px;flex-wrap:wrap;margin:8px 0 14px;";

    const gpsButton = document.createElement("button");
    gpsButton.type = "button";
    gpsButton.id = "use-current-location";
    gpsButton.textContent = "◎ Use my current location";

    gpsButton.style.cssText =
        "padding:10px 14px;border:0;border-radius:8px;cursor:pointer;background:#176b66;color:white;";

    const typedButton = document.createElement("button");
    typedButton.type = "button";
    typedButton.textContent = "Enter an address";

    typedButton.style.cssText =
        "padding:10px 14px;border:1px solid #176b66;border-radius:8px;cursor:pointer;background:white;color:#176b66;";

    gpsButton.addEventListener("click", async () => {
        const error = document.getElementById("journey-error");

        gpsButton.disabled = true;
        gpsButton.textContent = "Getting location...";

        if (error) error.textContent = "";

        try {
            selectedOriginCoordinates = await getCurrentGPSLocation();

            originInput.value = "Current GPS location";

            if (error) {
                error.textContent =
                    "Location detected. Press Find My Journey.";
            }

        } catch (err) {
            selectedOriginCoordinates = null;

            if (error) {
                error.textContent = err.message;
            }

        } finally {
            gpsButton.disabled = false;
            gpsButton.textContent = "◎ Use my current location";
        }
    });

    typedButton.addEventListener("click", () => {
        selectedOriginCoordinates = null;
        originInput.value = "";
        originInput.focus();
    });

    originInput.addEventListener("input", () => {
        selectedOriginCoordinates = null;
    });

    wrapper.append(gpsButton, typedButton);

    originInput.insertAdjacentElement("afterend", wrapper);
}

// Display the response from the new multimodal backend.

// =============================================
// DISPLAY JOURNEY RESULTS - VISUAL ROUTE DESIGN
// =============================================

function displayJourneyResults(data, container) {
    container.innerHTML = "";

    if (
        !data ||
        !data.success ||
        !Array.isArray(data.legs) ||
        data.legs.length === 0
    ) {
        container.textContent =
            data?.message || "No routes were found.";
        return;
    }

    // Main heading
    const heading = document.createElement("h3");
    heading.textContent = "Your Journey Routes";
    heading.style.cssText = `
        color: #F5E9D0;
        font-size: 24px;
        margin: 25px 0 20px;
    `;
    container.appendChild(heading);

    // Helper to create styled text
    function createText(tag, text, styles = "") {
        const element = document.createElement(tag);
        element.textContent = text;
        element.style.cssText = styles;
        return element;
    }

    // Helper to create stop sequence visualization
    function createStopSequence(stops, color, label) {
        const wrapper = document.createElement("div");

        wrapper.style.cssText = `
            margin-top: 14px;
            padding: 14px;
            background: rgba(255,255,255,0.04);
            border-radius: 12px;
        `;

        wrapper.appendChild(
            createText("p", label, `
                font-weight: bold;
                color: ${color};
                margin: 0 0 12px;
                font-size: 13px;
            `)
        );

        const sequence = document.createElement("div");

        sequence.style.cssText = `
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
        `;

        (stops || []).forEach((stop, index) => {
            const station = document.createElement("span");

            station.textContent = stop;

            station.style.cssText = `
                display: inline-block;
                padding: 8px 12px;
                border-radius: 20px;
                background: ${color};
                color: white;
                font-size: 12px;
                font-weight: 600;
                max-width: 100%;
                overflow-wrap: anywhere;
            `;

            sequence.appendChild(station);

            if (index < stops.length - 1) {
                const arrow = document.createElement("span");

                arrow.textContent = "→";

                arrow.style.cssText = `
                    color: #F5E9D0;
                    font-weight: bold;
                    font-size: 16px;
                `;

                sequence.appendChild(arrow);
            }
        });

        wrapper.appendChild(sequence);

        return wrapper;
    }

    // Each journey leg
    data.legs.forEach((leg, index) => {
        const section = document.createElement("section");

        section.className = "journey-result-leg";

        section.style.cssText = `
            margin: 22px 0;
            padding: 20px;
            background: rgba(17, 91, 100, 0.35);
            border: 1px solid rgba(245,233,208,0.35);
            border-radius: 18px;
        `;

        const title = createText(
            "h4",
            `Leg ${index + 1}: ${leg.from || "Starting point"} → ${leg.to || "Destination"}`,
            `
                color: #F5E9D0;
                font-size: 18px;
                margin: 0 0 18px;
            `
        );

        section.appendChild(title);

        // Route comparison
        const comparison = leg.comparison;

        if (comparison) {
            const comparisonBox = document.createElement("div");

            comparisonBox.style.cssText = `
                background: #F5E9D0;
                color: #164F59;
                padding: 18px;
                border-radius: 16px;
                margin-bottom: 20px;
            `;

            comparisonBox.appendChild(
                createText("h5", "Compare Your Routes", `
                    margin: 0 0 12px;
                    font-size: 16px;
                    color: #164F59;
                `)
            );

            const comparisonItems = [
                ["⚡ Fastest", comparison.fastest],
                ["💰 Cheapest", comparison.cheapest],
                ["⭐ Recommended", comparison.recommended]
            ];

            comparisonItems.forEach(([label, option]) => {
                let details = "Not available";

                if (option) {
                    details =
                        `${option.name || "Route"} · ` +
                        `${option.estimated_duration_min ?? "—"} min`;

                    if (label === "💰 Cheapest") {
                        const amount = option.fare?.amount;

                        details +=
                            amount == null
                                ? " · Fare unavailable"
                                : amount === 0
                                ? " · Free"
                                : ` · ₹${amount}`;
                    }
                }

                comparisonBox.appendChild(
                    createText("p", `${label}: ${details}`, `
                        margin: 8px 0;
                        font-size: 13px;
                        color: #164F59;
                    `)
                );
            });

            if (comparison.recommendation_reason) {
                comparisonBox.appendChild(
                    createText(
                        "p",
                        comparison.recommendation_reason,
                        `
                            border-top: 1px solid #D4C8B6;
                            padding-top: 10px;
                            margin-top: 12px;
                            font-size: 12px;
                            color: #7F0508;
                        `
                    )
                );
            }

            section.appendChild(comparisonBox);
        }

        // Individual route options
        const options = Array.isArray(leg.options)
            ? leg.options
            : [];

        options.forEach(option => {
            const card = document.createElement("article");

            card.className = "journey-route-option";

            card.style.cssText = `
                background: rgba(10, 64, 74, 0.75);
                border: 1px solid rgba(245,233,208,0.45);
                border-radius: 16px;
                padding: 20px;
                margin: 14px 0;
                color: #F5E9D0;
                box-shadow: 0 4px 12px rgba(0,0,0,0.12);
            `;

            const routeName =
                option.name ||
                (option.modes || []).join(" + ") ||
                "Route option";

            card.appendChild(
                createText("h5", routeName, `
                    color: #F5E9D0;
                    font-size: 17px;
                    margin: 0 0 16px;
                `)
            );

            // Summary details
            const summary = document.createElement("div");

            summary.style.cssText = `
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
                margin-bottom: 14px;
            `;

            const summaryItems = [
                `⏱ ${option.estimated_duration_min ?? "—"} min`,
                `📍 ${option.total_distance_km ?? "—"} km`,
                `🚶 Walking: ${option.walking_distance_km ?? "—"} km`,
                `🔄 Transfers: ${option.transfers ?? "—"}`
            ];

            summaryItems.forEach(item => {
                const badge = document.createElement("span");

                badge.textContent = item;

                badge.style.cssText = `
                    background: rgba(245,233,208,0.12);
                    border: 1px solid rgba(245,233,208,0.25);
                    padding: 8px 12px;
                    border-radius: 20px;
                    font-size: 12px;
                    color: #F5E9D0;
                `;

                summary.appendChild(badge);
            });

            card.appendChild(summary);

            // Fare
            const fare = option.fare || {};

            let fareText = "Fare unavailable";

            if (fare.amount === 0) {
                fareText = "Free";
            } else if (fare.amount != null) {
                fareText =
                    `₹${fare.amount} (${fare.status || "estimate"})`;
            }

            card.appendChild(
                createText("p", `💰 Fare: ${fareText}`, `
                    color: #F5E9D0;
                    font-weight: 600;
                    margin: 10px 0 16px;
                `)
            );

            // Route segments
            const segments = Array.isArray(option.segments)
                ? option.segments
                : [];

            segments.forEach(segment => {
                const mode = segment.mode || "ROUTE";

                const segmentBox = document.createElement("div");

                segmentBox.style.cssText = `
                    margin-top: 14px;
                    padding: 16px;
                    background: rgba(255,255,255,0.04);
                    border-radius: 12px;
                    border-left: 4px solid ${
                        mode === "METRO"
                            ? "#8B5CF6"
                            : mode === "BMTC"
                            ? "#F97316"
                            : mode === "WALK"
                            ? "#22C55E"
                            : "#60A5FA"
                    };
                `;

                const modeColor =
                    mode === "METRO"
                        ? "#C4B5FD"
                        : mode === "BMTC"
                        ? "#FDBA74"
                        : mode === "WALK"
                        ? "#86EFAC"
                        : "#93C5FD";

                segmentBox.appendChild(
                    createText("h6", mode, `
                        color: ${modeColor};
                        font-size: 14px;
                        font-weight: bold;
                        margin: 0 0 12px;
                    `)
                );

                // WALK and DRIVE
                if (mode === "WALK" || mode === "DRIVE") {
                    segmentBox.appendChild(
                        createText(
                            "p",
                            `${segment.distance_km ?? "—"} km · ` +
                            `${segment.duration_min ?? "—"} min` +
                            (segment.source
                                ? ` · ${segment.source}`
                                : ""),
                            `
                                color: #F5E9D0;
                                font-size: 13px;
                                margin: 0;
                            `
                        )
                    );
                }

                // BMTC bus route
                else if (mode === "BMTC") {
                    segmentBox.appendChild(
                        createText(
                            "p",
                            `🚌 Bus Routes: ${
                                (segment.route_numbers || []).join(", ") ||
                                "Unavailable"
                            }`,
                            `
                                color: #FDBA74;
                                font-weight: bold;
                                margin: 0 0 10px;
                            `
                        )
                    );

                    segmentBox.appendChild(
                        createText(
                            "p",
                            `Board at: ${segment.boarding_stop || "—"}`,
                            `
                                color: #F5E9D0;
                                margin: 6px 0;
                                font-size: 13px;
                            `
                        )
                    );

                    segmentBox.appendChild(
                        createText(
                            "p",
                            `Get off at: ${segment.destination_stop || "—"}`,
                            `
                                color: #F5E9D0;
                                margin: 6px 0;
                                font-size: 13px;
                            `
                        )
                    );

                    segmentBox.appendChild(
                        createStopSequence(
                            segment.full_stop_sequence || [],
                            "#C65D16",
                            "🚌 BUS STOP SEQUENCE"
                        )
                    );

                    segmentBox.appendChild(
                        createText(
                            "p",
                            `Bus travel time: ${segment.duration_min ?? "—"} min`,
                            `
                                color: #F5E9D0;
                                margin: 12px 0 0;
                                font-size: 13px;
                            `
                        )
                    );
                }

                // METRO route
                else if (mode === "METRO") {
                    segmentBox.appendChild(
                        createText(
                            "p",
                            `🚇 Metro Line: ${segment.line || "Metro"}`,
                            `
                                color: #C4B5FD;
                                font-weight: bold;
                                margin: 0 0 12px;
                            `
                        )
                    );

                    segmentBox.appendChild(
                        createText(
                            "p",
                            `Board at: ${segment.boarding_station || "—"}`,
                            `
                                color: #F5E9D0;
                                margin: 6px 0;
                                font-size: 13px;
                            `
                        )
                    );

                    segmentBox.appendChild(
                        createText(
                            "p",
                            `Exit at: ${segment.alighting_station || "—"}`,
                            `
                                color: #F5E9D0;
                                margin: 6px 0;
                                font-size: 13px;
                            `
                        )
                    );

                    segmentBox.appendChild(
                        createStopSequence(
                            segment.stations || [],
                            "#7C3AED",
                            "🚇 METRO STATION SEQUENCE"
                        )
                    );

                    segmentBox.appendChild(
                        createText(
                            "p",
                            `Stops: ${segment.stop_count ?? "—"} · ` +
                            `Ride time: ${segment.duration_min ?? "—"} min`,
                            `
                                color: #F5E9D0;
                                margin: 12px 0 0;
                                font-size: 13px;
                            `
                        )
                    );
                }

                card.appendChild(segmentBox);
            });

            section.appendChild(card);
        });

        if (options.length === 0) {
            section.appendChild(
                createText(
                    "p",
                    "No nearby public transport route was found.",
                    "color: #F5E9D0;"
                )
            );
        }

        container.appendChild(section);
    });

    // Limitations
    if (
        Array.isArray(data.limitations) &&
        data.limitations.length > 0
    ) {
        container.appendChild(
            createText(
                "p",
                "Note: " + data.limitations.join(" "),
                `
                    color: #F5E9D0;
                    font-size: 12px;
                    margin-top: 16px;
                `
            )
        );
    }
}


// Find routes when the user presses the button.
if (journeyButton) {
    journeyButton.addEventListener("click", async function() {
        const originInput =
            document.getElementById("journey-origin");

        const error =
            document.getElementById("journey-error");

        const results =
            document.getElementById("journey-results");

        if (!originInput || !error || !results) return;

        const originText = originInput.value.trim();

        error.textContent = "";
        results.innerHTML = "";

        if (!originText) {
            error.textContent =
                "Enter your home address or use the GPS button.";
            return;
        }

        if (!myTrip.length) {
            error.textContent =
                "Please add destinations to My Trip first.";
            return;
        }

        const destinations = [];

        for (const place of myTrip) {
            const coordinates =
                destinationCoordinates[place.name.trim().toLowerCase()];

            if (!coordinates) {
                error.textContent =
                    `Coordinates are not configured for ${place.name}.`;
                return;
            }

            destinations.push({
                name: place.name,
                lat: coordinates[0],
                lng: coordinates[1]
            });
        }

        journeyButton.disabled = true;
        journeyButton.textContent = "Calculating routes...";

        const loading = document.createElement("p");

        loading.textContent =
            "Finding nearby bus stops and Metro stations...";

        results.appendChild(loading);

        try {
            const originCoordinates =
                selectedOriginCoordinates ||
                await getLocationCoordinates(originText);

            const controller = new AbortController();

            const timeoutId = setTimeout(
                () => controller.abort(),
                90000
            );

            let response;

            try {
                response = await fetch(
                    `${API_URL}/multimodal/plan`,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            origin: originCoordinates,
                            destinations
                        }),
                        signal: controller.signal
                    }
                );

            } finally {
                clearTimeout(timeoutId);
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || "Route calculation failed."
                );
            }

            window.sancharaLatestJourney = {
    data: data,
    origin: originCoordinates,
    destinations: destinations
};

displayJourneyResults(data, results);

        } catch (err) {
            console.error("Journey error:", err);

            error.textContent =
                err.name === "AbortError"
                    ? "Route search took too long. The routing service may be busy. Please try again."
                    : (err.message || "Unable to calculate your journey.");

            results.innerHTML = "";

        } finally {
            journeyButton.disabled = false;
            journeyButton.textContent = "Find My Journey";
        }
    });
}

// Add the location controls when the page loads.
ensureOriginControls();

// =============================================
// 19. INITIALIZE MY TRIP
// =============================================

renderMyTrip();
renderJourneyStops();
refreshTripButtons();

console.log("SANCHARA script initialized successfully.");