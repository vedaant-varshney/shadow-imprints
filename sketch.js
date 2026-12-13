const CWIDTH = 800;
const CHEIGHT = 800;

let model;
let predictions = [];
let video;

let configParams = {
    handThickness: 85,
    handShrink: 3,
    showPreview: true,
};
let previewCanvas;
let previewCtx;
let settingsGui;

MAX_HANDS = 10;
// curr time in seconds
let time = 0;
PREP_WINDOW = 10;
let coordinator;

let clockRotation = 0;

// Light settings
let lightPos;
let spotLightPos;
let lightDir;

// Textures
let carpetTexture;
let rugTexture;
let ceilingTexture;
let nighttimeviewTexture;
let clockTexture;
let clockHandTexture;

// sounds
let clockTickSound;
let shutterSound;
let dreamscapeSound;

let room;
let shadowStore;

const posterAspect = 0.71;
const textureMap = new Map();

// Room Sizing (MANUAL, will be overwritten)
let ROOM_WIDTH = 1250; // Half the width of the room
let ROOM_HEIGHT = 850; // Half the height of the room
let ROOM_DEPTH = 1500; // Actual depth of the room

// Video and world scaling
let worldParams;
// Live hand buffer
let liveHandBuffer;
// Imprint buffer for old hand shadows
let imprintBuffer;



function preload() {
    wallpaperImage = loadImage("data/images/starwallpaper.jpg");
    carpetTexture = loadImage("data/images/carpettexture.png");
    rugTexture = loadImage("data/images/rugtexture.png");
    ceilingTexture = loadImage("data/images/ceilingtexture.png");
    nighttimeviewTexture = loadImage("data/images/nighttexture.png");
    clockTexture = loadImage("data/images/clock.png");
    clockHandTexture = loadImage("data/images/clockhand.png");

    textureMap.set("wallpaper", wallpaperImage);
    textureMap.set("carpet", carpetTexture);
    textureMap.set("rug", rugTexture);
    textureMap.set("ceiling", ceilingTexture);
    textureMap.set("night", nighttimeviewTexture);
    textureMap.set("clock", clockTexture);
    textureMap.set("clockhand", clockHandTexture);


    clockTickSound = loadSound("data/sound/clockticktrimmed.mp3");
    shutterSound = loadSound("data/sound/shutter.mp3");
    dreamscapeSound = loadSound("data/sound/dreamscape.mp3");

    model = ml5.handPose({ flipped: true, maxHands: 2, modelType: "full" });

}

function setup() {
    ROOM_WIDTH = windowWidth * 0.95;
    ROOM_HEIGHT = windowWidth * 0.70;
    ROOM_DEPTH = windowWidth * 1.85;

    shutterSound.setVolume(0.2);
    clockTickSound.setVolume(0.4);
    dreamscapeSound.setVolume(0.05);
    dreamscapeSound.loop();


    const videoWidth = 640;
    const videoHeight = 480;
    const videoCenterX = videoWidth / 2;
    const videoCenterY = videoHeight / 2;
    const worldScaleX = (ROOM_WIDTH / configParams.handShrink) / videoWidth;
    const worldScaleY = (ROOM_HEIGHT / configParams.handShrink) / videoHeight;
    worldParams = {
        videoWidth: videoWidth,
        videoHeight: videoHeight,
        videoCenterX: videoCenterX,
        videoCenterY: videoCenterY,
        worldScaleX: worldScaleX,
        worldScaleY: worldScaleY,
        sphereSize: configParams.handThickness
    }


    room = new Room(ROOM_WIDTH, ROOM_HEIGHT, ROOM_DEPTH, textureMap);
    coordinator = new Coordinator(PREP_WINDOW, 3, prepTrigger, warnTrigger)


    createCanvas(windowWidth, windowHeight, WEBGL);
    createSettings();
    createPreview();
    frameRate(24)
    liveHandBuffer= createGraphics(width, height, WEBGL);
    imprintBuffer = createGraphics(width, height, WEBGL);

    shadowStore = new ShadowStore(10, room, worldParams, imprintBuffer);

    video = createCapture(VIDEO, { flipped: true });
    video.size(videoWidth, videoHeight);
    video.hide();
    model.detectStart(video, (results) => { predictions = results; });

    // Behind viewer and in roughly middle height. Used for shadow casting.
    lightPos = createVector(0, 0, 350);
    spotLightPos = createVector(0, ROOM_HEIGHT - 10, 200);
    lightDir = createVector(0, -1, -0.3);

    // Load pixels for bump mapping
    carpetTexture.loadPixels();
    rugTexture.loadPixels();
    ceilingTexture.loadPixels();
}

// Runs every frame before draw
function update() {
    coordinator.update(deltaTime);
    // Update clock rotation
    clockRotation = coordinator.getProgress() * 2 * PI;
    room.clockPosition = clockRotation;

}

function draw() {
    update();
    drawPreview();

    noStroke();
    noCursor();
    background(10);

    // camera setup
    camera(0, 0, 600, 0, 0, 0, 0, 1, 0);
    perspective(PI / 3, windowWidth / windowHeight, 0.1, 10000);
    // base lighting + shadow light source
    ambientLight(60);
    // spotlight for added ambiance
    spotLight(255, 180, 110, spotLightPos, lightDir, PI / 2, 1);

    // Draw room
    room.draw();
    shadowStore.draw();

    // hand drawing
    if (predictions.length > 0) {
        for (prediction of predictions) {
            drawHandToBuffer(prediction.keypoints, room, worldParams, liveHandBuffer, false);
        }

        // Draw to canvas after hands have been drawn to buffer
        push();
        blendMode(MULTIPLY);
        tint(0, 0, 0, 190)
        image(liveHandBuffer, - width / 2, - height / 2, width, height);
        blendMode(BLEND);
        liveHandBuffer.clear();
        pop();
    }


}



function paramChanged(name) {
    if (name === "handShrink") {
        worldParams.worldScaleX = (ROOM_WIDTH / configParams.handShrink) / worldParams.videoWidth;
        worldParams.worldScaleY = (ROOM_HEIGHT / configParams.handShrink) / worldParams.videoHeight;
    }
    if (name === "handThickness") {
        worldParams.sphereSize = configParams.handThickness;
    }
}



function prepTrigger() {
    console.log("Prep window started, last prep window ended")
    shutterSound.play();
    shadowStore.addShadow(predictions);
}


function warnTrigger() {
    console.log("Warn function triggered")
    clockTickSound.play();
}


function createPreview() {
    previewCanvas = document.createElement("canvas");
    previewCanvas.width = 160;
    previewCanvas.height = 120;
    Object.assign(previewCanvas.style, {
        position: "fixed",
        left: "12px",
        bottom: "12px",
        width: "160px",
        height: "120px",
        zIndex: "1000",
        opacity: "0.75",
        border: "1px solid rgba(255, 255, 255, 0.5)",
        borderRadius: "6px",
        background: "#000",
        pointerEvents: "none",
    });
    document.body.appendChild(previewCanvas);
    previewCtx = previewCanvas.getContext("2d");
    updatePreviewVisibility();
}

function updatePreviewVisibility() {
    if (previewCanvas) previewCanvas.style.display = configParams.showPreview ? "block" : "none";
}

function drawPreview() {
    if (!previewCtx || !configParams.showPreview || !video || !video.elt.videoWidth) return;
    const w = previewCanvas.width;
    const h = previewCanvas.height;
    const sx = w / worldParams.videoWidth;
    const sy = h / worldParams.videoHeight;
    previewCtx.save();
    previewCtx.clearRect(0, 0, w, h);
    previewCtx.translate(w, 0);
    previewCtx.scale(-1, 1);
    previewCtx.drawImage(video.elt, 0, 0, w, h);
    previewCtx.restore();
    previewCtx.fillStyle = "#ff5a5a";
    for (const prediction of predictions) {
        for (const kp of prediction.keypoints) {
            previewCtx.beginPath();
            previewCtx.arc(kp.x * sx, kp.y * sy, 2, 0, 2 * Math.PI);
            previewCtx.fill();
        }
    }
}

function createSettings() {
    settingsGui = createGui("Settings");
    settingsGui.prototype.addRange("Hand Thickness", 10, 200, configParams.handThickness, 1, (v) => {
        configParams.handThickness = v;
        paramChanged("handThickness");
    });
    settingsGui.prototype.addRange("Hand Shrink", 0.1, 10, configParams.handShrink, 0.1, (v) => {
        configParams.handShrink = v;
        paramChanged("handShrink");
    });
    settingsGui.prototype.addBoolean("Camera Preview", configParams.showPreview, (v) => {
        configParams.showPreview = v;
        updatePreviewVisibility();
    });
    settingsGui.setPosition(10, 10);
    settingsGui.prototype.setKey("H");

    const button = createButton("Settings");
    button.style("position", "fixed");
    button.style("right", "12px");
    button.style("bottom", "12px");
    button.style("z-index", "1000");
    button.style("padding", "10px 16px");
    button.style("font", "16px sans-serif");
    button.style("color", "#fff");
    button.style("background", "rgba(0, 0, 0, 0.6)");
    button.style("border", "1px solid rgba(255, 255, 255, 0.5)");
    button.style("border-radius", "6px");
    button.mousePressed(() => settingsGui.toggleVisibility());
    if (windowWidth < 768) settingsGui.hide();
}

function mousePressed(event) {
    if (event && event.target && event.target.tagName !== "CANVAS") return;
    console.log("Shadows cleared")
    if (mouseButton === LEFT) {
        shadowStore.clear();
    }
}
