import cv2
import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import base64
import json
import math
import asyncio

app = FastAPI(title="Steering Angle Detection Real-Time API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def detect_steering_angle(image):
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 50, 150)
    
    height, width = gray.shape
    mask = np.zeros_like(gray)
    roi_vertices = np.array([[(0, height), (width, height), (width, height//2), (0, height//2)]], dtype=np.int32)
    cv2.fillPoly(mask, roi_vertices, 255)
    masked_edges = cv2.bitwise_and(edges, mask)

    circles = cv2.HoughCircles(blurred, cv2.HOUGH_GRADIENT, 1, 100, 
                                param1=50, param2=30, minRadius=50, maxRadius=int(height/2))

    angle = 0
    confidence = 0
    viz = image.copy()

    if circles is not None:
        circles = np.uint16(np.around(circles))
        main_circle = sorted(circles[0, :], key=lambda x: x[2], reverse=True)[0]
        cx, cy, r = main_circle
        cv2.circle(viz, (cx, cy), r, (0, 255, 0), 2)
        cv2.circle(viz, (cx, cy), 2, (0, 0, 255), 3)
        
        lines = cv2.HoughLinesP(masked_edges, 1, np.pi/180, 50, minLineLength=30, maxLineGap=10)
        if lines is not None:
            angles = []
            for line in lines:
                x1, y1, x2, y2 = line[0]
                theta = math.degrees(math.atan2(y2 - y1, x2 - x1))
                angles.append(theta)
            if angles:
                angle = np.mean(angles)
                if angle > 90: angle -= 180
                elif angle < -90: angle += 180
                confidence = min(100, len(angles) * 10)
    
    return angle, confidence, edges, mask, viz

def img_to_base64(img):
    _, buffer = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 60])
    return base64.b64encode(buffer).decode('utf-8')

@app.websocket("/ws-steering")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    try:
        while True:
            # Receive base64 frame from client
            data = await websocket.receive_text()
            header, encoded = data.split(",", 1)
            binary_data = base64.b64decode(encoded)
            
            nparr = np.frombuffer(binary_data, np.uint8)
            img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            
            if img is not None:
                angle, confidence, edges, roi, detection = detect_steering_angle(img)
                
                direction = "Straight"
                if angle > 5: direction = "Right"
                elif angle < -5: direction = "Left"
                
                response = {
                    "angle": round(float(angle), 2),
                    "confidence": round(float(confidence), 2),
                    "direction": direction,
                    "visualization": {
                        "edges": img_to_base64(edges),
                        "roi": img_to_base64(roi),
                        "detection": img_to_base64(detection)
                    }
                }
                await websocket.send_text(json.dumps(response))
            
    except WebSocketDisconnect:
        print("Client disconnected")
    except Exception as e:
        print(f"Error: {e}")

@app.post("/process-frame")
async def process_frame(file: UploadFile = File(...)):
    contents = await file.read()
    nparr = np.frombuffer(contents, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    if img is None:
        raise HTTPException(status_code=400, detail="Invalid image")
    
    angle, confidence, edges, roi, detection = detect_steering_angle(img)
    
    direction = "Straight"
    if angle > 5: direction = "Right"
    elif angle < -5: direction = "Left"
    
    return {
        "angle": round(float(angle), 2),
        "confidence": round(float(confidence), 2),
        "direction": direction,
        "visualization": {
            "edges": img_to_base64(edges),
            "roi": img_to_base64(roi),
            "detection": img_to_base64(detection)
        }
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
