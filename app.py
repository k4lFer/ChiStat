from flask import Flask, request, jsonify, render_template
import os
import uuid
import pandas as pd
from analysis.chi_square import ChiSquareAnalyzer

app = Flask(__name__)
app.config['UPLOAD_FOLDER'] = 'uploads'
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # 16MB

ALLOWED_EXTENSIONS = {'xlsx', 'xls'}


def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/upload', methods=['POST'])
def upload_file():
    if 'file' not in request.files:
        return jsonify({'error': 'No se encontró archivo'}), 400

    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No se seleccionó archivo'}), 400

    if not allowed_file(file.filename):
        return jsonify({'error': 'Solo se permiten archivos Excel (.xlsx, .xls)'}), 400

    filename = f"{uuid.uuid4().hex}.xlsx"
    filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
    file.save(filepath)

    try:
        df = pd.read_excel(filepath)
        columns = df.columns.tolist()
        preview = df.head(5).to_dict(orient='records')
        shape = df.shape

        return jsonify({
            'success': True,
            'filename': filename,
            'columns': columns,
            'preview': preview,
            'rows': shape[0],
            'cols': shape[1]
        })
    except Exception as e:
        os.remove(filepath)
        return jsonify({'error': f'Error al leer el archivo: {str(e)}'}), 400


@app.route('/api/analyze', methods=['POST'])
def analyze():
    data = request.get_json()
    filename = data.get('filename')
    col1 = data.get('col1')
    col2 = data.get('col2')

    if not all([filename, col1, col2]):
        return jsonify({'error': 'Faltan parámetros requeridos'}), 400

    if col1 == col2:
        return jsonify({'error': 'Las dos columnas deben ser diferentes'}), 400

    filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
    if not os.path.exists(filepath):
        return jsonify({'error': 'Archivo no encontrado. Por favor sube el archivo nuevamente'}), 404

    auto_bin = bool(data.get('auto_bin', False))

    try:
        df = pd.read_excel(filepath)
        analyzer = ChiSquareAnalyzer(df)
        result = analyzer.run(col1, col2, auto_bin_numeric=auto_bin)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


if __name__ == '__main__':
    os.makedirs('uploads', exist_ok=True)
    app.run(debug=True, port=5000)