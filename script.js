const gridWidthInput = document.getElementById("grid-width");
const gridHeightInput = document.getElementById("grid-height");
const generateBtn = document.getElementById("generate-btn");
const colorPicker = document.getElementById("color-picker");
const colorHex = document.getElementById("color-hex");
const drawBtn = document.getElementById("draw-btn");
const eraseBtn = document.getElementById("erase-btn");
const fillBtn = document.getElementById("fill-btn");
const undoBtn = document.getElementById("undo-btn");
const redoBtn = document.getElementById("redo-btn");
const projectNameInput = document.getElementById("project-name");
const savedProjectsSelect = document.getElementById("saved-projects");
const saveBtn = document.getElementById("save-btn");
const loadBtn = document.getElementById("load-btn");
const deleteBtn = document.getElementById("delete-btn");
const exportBtn = document.getElementById("export-btn");
const clearBtn = document.getElementById("clear-btn");
const pixelCanvas = document.getElementById("pixel-canvas");

const MIN_SIZE = 1;
const MAX_SIZE = 64;
const STORAGE_KEY = "pixel-art-maker-projects";
const AUTOSAVE_KEY = "pixel-art-maker-autosave";
const MAX_HISTORY = 30;

let activeTool = "draw";
let activeColor = colorPicker.value;
let isPointerDown = false;
let strokeStarted = false;
let currentWidth = clampGridSize(gridWidthInput.value);
let currentHeight = clampGridSize(gridHeightInput.value);
let gridState = createEmptyGrid(currentWidth, currentHeight);
let historyStack = [];
let redoStack = [];

function clampGridSize(value) {
    const numberValue = Number(value);

    if (Number.isNaN(numberValue)) {
        return 16;
    }

    return Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.floor(numberValue)));
}

function createEmptyGrid(width, height) {
    return Array.from({ length: width * height }, () => "");
}

function getSavedProjects() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        return saved ? JSON.parse(saved) : [];
    } catch {
        return [];
    }
}

function setSavedProjects(projects) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    updateSavedProjectsMenu();
}

function getAutosavedProject() {
    try {
        const saved = localStorage.getItem(AUTOSAVE_KEY);
        return saved ? JSON.parse(saved) : null;
    } catch {
        return null;
    }
}

function persistAutosave() {
    localStorage.setItem(
        AUTOSAVE_KEY,
        JSON.stringify({
            name: projectNameInput.value.trim() || "Untitled artwork",
            width: currentWidth,
            height: currentHeight,
            cells: gridState,
            activeColor,
            savedAt: Date.now(),
        }),
    );
}

function updateSavedProjectsMenu() {
    const projects = getSavedProjects().slice().sort((left, right) => right.savedAt - left.savedAt);
    savedProjectsSelect.innerHTML = "";

    if (projects.length === 0) {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "No saved projects";
        savedProjectsSelect.appendChild(option);
        savedProjectsSelect.disabled = true;
        return;
    }

    savedProjectsSelect.disabled = false;

    for (const project of projects) {
        const option = document.createElement("option");
        option.value = project.id;
        option.textContent = `${project.name} (${project.width}x${project.height})`;
        savedProjectsSelect.appendChild(option);
    }
}

function updateUndoRedoButtons() {
    undoBtn.disabled = historyStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;
}

function syncCanvasFromState() {
    const cells = pixelCanvas.querySelectorAll(".pixel-cell");

    cells.forEach((cell, index) => {
        cell.style.backgroundColor = gridState[index] || "#ffffff";
    });
}

function captureHistory() {
    historyStack.push(gridState.slice());

    if (historyStack.length > MAX_HISTORY) {
        historyStack.shift();
    }

    redoStack = [];
    updateUndoRedoButtons();
}

function rebuildCanvas(width, height, cells) {
    currentWidth = width;
    currentHeight = height;
    gridState = createEmptyGrid(width, height);

    for (let index = 0; index < Math.min(cells.length, gridState.length); index += 1) {
        gridState[index] = cells[index] || "";
    }

    gridWidthInput.value = width;
    gridHeightInput.value = height;

    pixelCanvas.innerHTML = "";
    pixelCanvas.style.gridTemplateColumns = `repeat(${width}, var(--cell-size))`;
    pixelCanvas.style.gridTemplateRows = `repeat(${height}, var(--cell-size))`;

    for (let index = 0; index < gridState.length; index += 1) {
        const cell = document.createElement("div");
        cell.className = "pixel-cell";
        cell.dataset.index = String(index);
        cell.style.backgroundColor = gridState[index] || "#ffffff";
        pixelCanvas.appendChild(cell);
    }

    updateUndoRedoButtons();
}

function buildGrid(options = {}) {
    const width = clampGridSize(options.width ?? gridWidthInput.value);
    const height = clampGridSize(options.height ?? gridHeightInput.value);
    const cells = options.cells ?? createEmptyGrid(width, height);

    rebuildCanvas(width, height, cells);

    if (options.name) {
        projectNameInput.value = options.name;
    }

    if (options.activeColor) {
        activeColor = options.activeColor;
        colorPicker.value = activeColor;
        colorHex.textContent = activeColor.toLowerCase();
    }

    if (!options.preserveHistory) {
        historyStack = [];
        redoStack = [];
        updateUndoRedoButtons();
    }

    if (!options.skipAutosave) {
        persistAutosave();
    }
}

function paintCell(index, color) {
    if (index < 0 || index >= gridState.length) {
        return;
    }

    gridState[index] = color;

    const cell = pixelCanvas.children[index];
    if (cell) {
        cell.style.backgroundColor = color || "#ffffff";
    }
}

function floodFill(startIndex, fillColor) {
    const targetColor = gridState[startIndex];

    if (targetColor === fillColor) {
        return;
    }

    const stack = [startIndex];

    while (stack.length > 0) {
        const index = stack.pop();

        if (gridState[index] !== targetColor) {
            continue;
        }

        gridState[index] = fillColor;

        const row = Math.floor(index / currentWidth);
        const column = index % currentWidth;

        if (column > 0) {
            stack.push(index - 1);
        }

        if (column < currentWidth - 1) {
            stack.push(index + 1);
        }

        if (row > 0) {
            stack.push(index - currentWidth);
        }

        if (row < currentHeight - 1) {
            stack.push(index + currentWidth);
        }
    }
}

function applyToolToIndex(index, isStrokeStart = false) {
    if (activeTool === "fill") {
        if (!isStrokeStart) {
            return;
        }

        captureHistory();
        floodFill(index, activeColor);
        syncCanvasFromState();
        persistAutosave();
        return;
    }

    if (isStrokeStart && !strokeStarted) {
        captureHistory();
        strokeStarted = true;
    }

    if (activeTool === "erase") {
        paintCell(index, "");
    } else {
        paintCell(index, activeColor);
    }

    persistAutosave();
}

function setActiveTool(tool) {
    activeTool = tool;

    [drawBtn, eraseBtn, fillBtn].forEach((button) => button.classList.remove("active-tool"));

    if (tool === "draw") {
        drawBtn.classList.add("active-tool");
    } else if (tool === "erase") {
        eraseBtn.classList.add("active-tool");
    } else {
        fillBtn.classList.add("active-tool");
    }
}

function clearCanvas() {
    captureHistory();
    gridState = createEmptyGrid(currentWidth, currentHeight);
    syncCanvasFromState();
    persistAutosave();
}

function undoAction() {
    if (historyStack.length === 0) {
        return;
    }

    redoStack.push(gridState.slice());
    gridState = historyStack.pop();
    syncCanvasFromState();
    updateUndoRedoButtons();
    persistAutosave();
}

function redoAction() {
    if (redoStack.length === 0) {
        return;
    }

    historyStack.push(gridState.slice());
    gridState = redoStack.pop();
    syncCanvasFromState();
    updateUndoRedoButtons();
    persistAutosave();
}

function saveCurrentProject() {
    const projectName = projectNameInput.value.trim() || `Artwork ${getSavedProjects().length + 1}`;
    const projects = getSavedProjects();
    const updatedProjects = projects.filter((project) => project.name !== projectName);

    const project = {
        id: `${Date.now()}`,
        name: projectName,
        width: currentWidth,
        height: currentHeight,
        cells: gridState.slice(),
        activeColor,
        savedAt: Date.now(),
    };

    updatedProjects.push(project);
    setSavedProjects(updatedProjects);
    projectNameInput.value = projectName;
    savedProjectsSelect.value = project.id;
    persistAutosave();
}

function loadSelectedProject() {
    const project = getSavedProjects().find((entry) => entry.id === savedProjectsSelect.value);

    if (!project) {
        return;
    }

    projectNameInput.value = project.name;
    buildGrid({
        width: project.width,
        height: project.height,
        cells: project.cells,
        activeColor: project.activeColor || activeColor,
        skipAutosave: true,
    });
    persistAutosave();
}

function deleteSelectedProject() {
    const selectedProjectId = savedProjectsSelect.value;

    if (!selectedProjectId) {
        return;
    }

    const updatedProjects = getSavedProjects().filter((project) => project.id !== selectedProjectId);
    setSavedProjects(updatedProjects);
}

function exportCanvasAsPng() {
    const exportCellSize = 32;
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = currentWidth * exportCellSize;
    exportCanvas.height = currentHeight * exportCellSize;

    const context = exportCanvas.getContext("2d");
    if (!context) {
        return;
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

    gridState.forEach((color, index) => {
        if (!color) {
            return;
        }

        const row = Math.floor(index / currentWidth);
        const column = index % currentWidth;
        context.fillStyle = color;
        context.fillRect(column * exportCellSize, row * exportCellSize, exportCellSize, exportCellSize);
    });

    const link = document.createElement("a");
    link.download = `${projectNameInput.value.trim() || "pixel-art"}.png`;
    link.href = exportCanvas.toDataURL("image/png");
    link.click();
}

function handleCanvasPointerDown(event) {
    const cell = event.target.closest(".pixel-cell");

    if (!cell) {
        return;
    }

    isPointerDown = true;
    strokeStarted = false;
    event.preventDefault();
    applyToolToIndex(Number(cell.dataset.index), true);
}

function handleCanvasPointerOver(event) {
    if (!isPointerDown || activeTool === "fill") {
        return;
    }

    const cell = event.target.closest(".pixel-cell");

    if (!cell) {
        return;
    }

    applyToolToIndex(Number(cell.dataset.index), false);
}

function stopPainting() {
    isPointerDown = false;
    strokeStarted = false;
}

generateBtn.addEventListener("click", () => {
    buildGrid();
});

drawBtn.addEventListener("click", () => {
    setActiveTool("draw");
});

eraseBtn.addEventListener("click", () => {
    setActiveTool("erase");
});

fillBtn.addEventListener("click", () => {
    setActiveTool("fill");
});

undoBtn.addEventListener("click", undoAction);
redoBtn.addEventListener("click", redoAction);
saveBtn.addEventListener("click", saveCurrentProject);
loadBtn.addEventListener("click", loadSelectedProject);
deleteBtn.addEventListener("click", deleteSelectedProject);
exportBtn.addEventListener("click", exportCanvasAsPng);
clearBtn.addEventListener("click", clearCanvas);

colorPicker.addEventListener("input", (event) => {
    activeColor = event.target.value;
    colorHex.textContent = activeColor.toLowerCase();
});

pixelCanvas.addEventListener("pointerdown", handleCanvasPointerDown);
pixelCanvas.addEventListener("pointerover", handleCanvasPointerOver);
pixelCanvas.addEventListener("pointerup", stopPainting);
pixelCanvas.addEventListener("pointerleave", stopPainting);
pixelCanvas.addEventListener("pointercancel", stopPainting);
pixelCanvas.addEventListener("dragstart", (event) => event.preventDefault());

document.addEventListener("pointerup", stopPainting);
document.addEventListener("pointercancel", stopPainting);

const autosavedProject = getAutosavedProject();

if (autosavedProject) {
    buildGrid({
        width: autosavedProject.width,
        height: autosavedProject.height,
        cells: autosavedProject.cells,
        activeColor: autosavedProject.activeColor || activeColor,
        name: autosavedProject.name,
        skipAutosave: true,
    });
} else {
    buildGrid({ skipAutosave: true });
}

updateSavedProjectsMenu();
updateUndoRedoButtons();
