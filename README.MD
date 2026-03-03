# Instalación y Ejecución del Proyecto (Windows)

Este proyecto está desarrollado en **Python** y utiliza un entorno virtual para aislar las dependencias.

---

## Requisitos Previos

Antes de comenzar, asegúrate de tener instalado:

- Python 3.10 o superior de preferencia 3.12
- pip (incluido con Python)

Para verificar tu instalación:

```bash
python --version
pip --version
```

---

## Crear el Entorno Virtual

Desde la carpeta raíz del proyecto, ejecuta:

```bash
python -m venv env
```

Esto creará una carpeta llamada `env` que contendrá el entorno virtual.

---

## Activar el Entorno Virtual (Windows)

En **PowerShell**:

```bash
.\env\Scripts\Activate
```

En **CMD**:

```bash
env\Scripts\activate
```

Si la activación fue correcta, verás algo como:

```
(env) C:\ruta\del\chi_square_app>
```

---

## Instalar Dependencias

Con el entorno activado, ejecuta:

```bash
pip install -r requirements.txt
```

Esto instalará todas las librerías necesarias para el proyecto.

---

## Ejecutar la Aplicación

Ejecuta el siguiente comando:

```bash
python app.py
```

---

## Acceder a la Aplicación

Una vez iniciada, abre tu navegador y entra a:

```
http://127.0.0.1:5000
```


