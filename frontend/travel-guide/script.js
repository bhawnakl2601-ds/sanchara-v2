
console.log("SANCHARA SCRIPT LOADED");

// =============================================
// 1. CHAT ELEMENTS AND CONFIGURATION
// =============================================

const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatMessages = document.getElementById("chat-messages");

const API_URL = "/api";

let conversationId = sessionStorage.getItem(
    "sanchara_conversation_id"
);


// =============================================
// 2. FORMAT GEMINI RESPONSES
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

        // Headings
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

        // Bullet points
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

        // Numbered lists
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
// 3. DISPLAY CHAT MESSAGES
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
// 4. ENSURE CONVERSATION EXISTS
// =============================================

async function ensureConversation() {

    if (conversationId) {
        return conversationId;
    }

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
// 5. CHAT FORM SUBMISSION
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

            const response = await fetch(`${API_URL}/chat`, {

                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    message: userMessage,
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
// 6. NEW CONVERSATION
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

        chatMessages.innerHTML = "";

        displayMessage(
            "Hello! I'm SANCHARA. Where would you like to explore in Bengaluru?",
            "bot-message"
        );

        document.querySelectorAll(".add-to-trip").forEach(button => {
            button.classList.remove("is-added");
            button.textContent = "Add to Trip";
            button.disabled = false;
        });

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
// 7. MY TRIP FUNCTIONALITY
// =============================================

let myTrip = JSON.parse(
    localStorage.getItem("sanchara_my_trip") || "[]"
);

const tripDestinationsContainer =
    document.getElementById("trip-destinations");

const tripCountElement =
    document.getElementById("trip-count");

const emptyTripMessage =
    document.getElementById("empty-trip-message");


function saveMyTrip() {

    localStorage.setItem(
        "sanchara_my_trip",
        JSON.stringify(myTrip)
    );
}


// Render saved destinations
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

            const removed = myTrip[index];

            myTrip.splice(index, 1);

            saveMyTrip();
            renderMyTrip();

            document.querySelectorAll(".destination-card").forEach(card => {

                const name = card.querySelector("h3")?.textContent.trim();

                if (name === removed.name) {

                    const button = card.querySelector(".add-to-trip");

                    if (button) {
                        button.classList.remove("is-added");
                        button.textContent = "Add to Trip";
                        button.disabled = false;
                    }
                }
            });

        });

        card.append(info, removeButton);
        tripDestinationsContainer.appendChild(card);

    });

}


// Add destination to trip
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
}


// =============================================
// 8. CLEAR TRIP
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

        document.querySelectorAll(".add-to-trip").forEach(button => {
            button.classList.remove("is-added");
            button.textContent = "Add to Trip";
            button.disabled = false;
        });

    });

}


// =============================================
// 9. VIEW TRIP ON MAP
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

    });

}


// =============================================
// 10. ADD TO TRIP BUTTONS
// =============================================

renderMyTrip();

document.querySelectorAll(".add-to-trip").forEach(button => {

    button.addEventListener("click", async function() {

        const destinationCard = button.closest(".destination-card");

        if (!destinationCard) return;

        const destinationName = destinationCard
            .querySelector("h3")?.textContent.trim();

        const destinationDescription = destinationCard
            .querySelector("p")?.textContent.trim();

        if (!destinationName) return;

        button.disabled = true;
        button.textContent = "Adding...";

        try {

            await ensureConversation();

            const response = await fetch(
                `${API_URL}/add-to-trip`,
                {
                    method: "POST",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    body: JSON.stringify({
                        destination: destinationName,
                        description: destinationDescription,
                        conversation_id: conversationId
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || "Could not add destination"
                );
            }

            button.classList.add("is-added");
            button.textContent = "Added ✓";

            const categoryElement =
                destinationCard.querySelector(".destination-category");

            const destinationCategory = categoryElement
                ? categoryElement.textContent.trim().toLowerCase()
                : "destination";

            addDestinationToMyTrip(
                destinationName,
                destinationDescription,
                destinationCategory
            );

            displayMessage(
                `Add ${destinationName} to my trip`,
                "user-message"
            );

            displayMessage(data.reply, "bot-message");

        } catch (error) {

            console.error("Add to Trip error:", error);

            button.disabled = false;
            button.textContent = "Add to Trip";

            displayMessage(
                `I couldn't add ${destinationName} to your trip. Please try again.`,
                "bot-message"
            );

        }

    });

});
