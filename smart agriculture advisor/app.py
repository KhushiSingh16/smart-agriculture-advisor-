from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import numpy as np
import joblib
import json
import os
import requests
from datetime import datetime, timedelta

app = Flask(__name__, static_folder='frontend', static_url_path='')
CORS(app)  # Enable CORS for API requests

# Load the model, scaler, and crop dictionary
try:
    model = joblib.load("models/crop_model.pkl")
    scaler = joblib.load("models/scaler.pkl")
    with open("models/crop_dict.json", "r") as f:
        crop_dict = json.load(f)
    print("Model loaded successfully!")
except Exception as e:
    print(f"Error loading model: {e}")
    model = None
    scaler = None
    crop_dict = None

@app.route('/')
def index():
    """Serve the main HTML page"""
    try:
        return send_from_directory('frontend', 'Index.html')
    except Exception as e:
        return f"Error loading page: {str(e)}", 404

def get_weather_api_key():
    """Get weather API key from config or environment variable"""
    # Try to load from config file
    if os.path.exists('config.json'):
        try:
            with open('config.json', 'r') as f:
                config = json.load(f)
                return config.get('weather_api_key', '')
        except:
            pass
    
    # Try environment variable
    return os.getenv('WEATHER_API_KEY', '')

@app.route('/api/weather', methods=['POST'])
def get_weather():
    """API endpoint to fetch weather data for a location"""
    try:
        data = request.get_json()
        location = data.get('location', '')
        
        if not location:
            return jsonify({'error': 'Location is required'}), 400
        
        api_key = get_weather_api_key()
        if not api_key:
            return jsonify({
                'error': 'Weather API key not configured. Please set WEATHER_API_KEY environment variable or create config.json'
            }), 500
        
        # Get current weather
        current_url = f"http://api.openweathermap.org/data/2.5/weather?q={location}&appid={api_key}&units=metric"
        current_response = requests.get(current_url, timeout=10)
        
        if current_response.status_code != 200:
            return jsonify({
                'error': f'Weather API error: {current_response.json().get("message", "Unknown error")}'
            }), 400
        
        current_data = current_response.json()
        
        # Get 5-day forecast
        forecast_url = f"http://api.openweathermap.org/data/2.5/forecast?q={location}&appid={api_key}&units=metric"
        forecast_response = requests.get(forecast_url, timeout=10)
        
        forecast_data = None
        if forecast_response.status_code == 200:
            forecast_data = forecast_response.json()
        
        # Extract current weather
        # Calculate rainfall - use 3h forecast if available, otherwise estimate from 1h
        rainfall = 0
        if current_data.get('rain'):
            if '1h' in current_data['rain']:
                rainfall = current_data['rain']['1h'] * 24  # Convert hourly to daily estimate
            elif '3h' in current_data['rain']:
                rainfall = current_data['rain']['3h'] * 8  # Convert 3h to daily estimate
        
        current_weather = {
            'temperature': current_data['main']['temp'],
            'humidity': current_data['main']['humidity'],
            'rainfall': rainfall,
            'description': current_data['weather'][0]['description'],
            'icon': current_data['weather'][0]['icon'],
            'wind_speed': current_data.get('wind', {}).get('speed', 0),
            'pressure': current_data['main']['pressure']
        }
        
        # Process forecast data
        forecast_list = []
        if forecast_data:
            for item in forecast_data['list'][:40]:  # 5 days * 8 forecasts per day
                forecast_list.append({
                    'datetime': item['dt_txt'],
                    'temperature': item['main']['temp'],
                    'humidity': item['main']['humidity'],
                    'rainfall': item.get('rain', {}).get('3h', 0) if item.get('rain') else 0,
                    'description': item['weather'][0]['description'],
                    'icon': item['weather'][0]['icon']
                })
        
        return jsonify({
            'current': current_weather,
            'forecast': forecast_list,
            'location': current_data['name'],
            'country': current_data['sys']['country'],
            'success': True
        })
        
    except requests.exceptions.RequestException as e:
        return jsonify({
            'error': f'Error fetching weather data: {str(e)}'
        }), 500
    except Exception as e:
        return jsonify({
            'error': f'Error processing request: {str(e)}'
        }), 500

@app.route('/api/recommend', methods=['POST'])
def recommend():
    """API endpoint for crop recommendation"""
    if model is None or scaler is None:
        return jsonify({
            'error': 'Model not loaded. Please train the model first by running train_model.py'
        }), 500
    
    try:
        # Get data from request
        data = request.get_json()
        
        # Extract features
        N = float(data.get('N'))
        P = float(data.get('P'))
        K = float(data.get('K'))
        temperature = float(data.get('temperature'))
        humidity = float(data.get('humidity'))
        ph = float(data.get('ph'))
        rainfall = float(data.get('rainfall'))
        
        # Validate inputs
        if not all([N >= 0, P >= 0, K >= 0, temperature >= 0, 
                   0 <= humidity <= 100, 0 <= ph <= 14, rainfall >= 0]):
            return jsonify({'error': 'Invalid input values'}), 400
        
        # Create feature array
        features = np.array([[N, P, K, temperature, humidity, ph, rainfall]])
        
        # Scale features
        features_scaled = scaler.transform(features)
        
        # Predict crop
        prediction = model.predict(features_scaled)
        crop_index = int(prediction[0])
        
        # Get crop name
        crop_name = crop_dict.get(str(crop_index), "Unknown")
        
        # Generate farming tips
        tips = generate_farming_tips(N, P, K, temperature, humidity, ph, rainfall)
        
        return jsonify({
            'crop': crop_name,
            'crop_index': crop_index,
            'tips': tips,
            'success': True
        })
        
    except Exception as e:
        return jsonify({
            'error': f'Error processing request: {str(e)}'
        }), 500

def generate_farming_tips(N, P, K, temperature, humidity, ph, rainfall):
    """Generate farming tips based on input parameters"""
    tips = []
    
    if N < 50:
        tips.append("Nitrogen level is low, consider adding compost or organic fertilizer.")
    elif N > 100:
        tips.append("Nitrogen level is high, monitor for excessive vegetative growth.")
    
    if P < 40:
        tips.append("Phosphorus is a bit low; add bone meal or rock phosphate.")
    elif P > 80:
        tips.append("Phosphorus level is adequate to high.")
    
    if K < 40:
        tips.append("Potassium level is low; add potash or banana peel compost.")
    elif K > 80:
        tips.append("Potassium level is adequate.")
    
    if temperature < 20:
        tips.append("Temperature seems low, select crops suited for cooler climates.")
    elif temperature > 35:
        tips.append("High temperature detected; ensure frequent irrigation to prevent drying.")
    
    if humidity < 50:
        tips.append("Low humidity detected; increase irrigation or use mulch to retain moisture.")
    elif humidity > 80:
        tips.append("High humidity; monitor for fungal diseases and ensure good air circulation.")
    
    if ph < 5.5:
        tips.append("Soil is too acidic, add lime to balance pH.")
    elif ph > 8:
        tips.append("Soil is too alkaline; add compost or organic matter to lower pH.")
    
    if rainfall < 100:
        tips.append("Rainfall is low, ensure proper irrigation system.")
    elif rainfall > 300:
        tips.append("High rainfall expected; ensure proper drainage to prevent waterlogging.")
    
    # General tips
    tips.append("Maintain balanced soil nutrients for healthy crop growth.")
    tips.append("Rotate crops seasonally to keep soil fertile.")
    
    return tips

if __name__ == '__main__':
    # Check if model exists
    if not os.path.exists("models/crop_model.pkl"):
        print("Warning: Model not found. Please run train_model.py first to train the model.")
    
    app.run(debug=True, host='0.0.0.0', port=5000)

