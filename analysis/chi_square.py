import pandas as pd
import numpy as np
from scipy import stats


class ChiSquareAnalyzer:
    def __init__(self, df: pd.DataFrame):
        self.df = df

    # ── Cramer's V (corrected bias version) ──────────────────────────────
    """
    def _cramers_v(self, chi2: float, n: int, r: int, c: int) -> float:
        phi2 = chi2 / n
        phi2_corr = max(0, phi2 - ((c - 1) * (r - 1)) / (n - 1))
        r_corr = r - ((r - 1) ** 2) / (n - 1)
        c_corr = c - ((c - 1) ** 2) / (n - 1)
        denominator = min(r_corr - 1, c_corr - 1)
        if denominator <= 0:
            return 0.0
        return float(np.sqrt(phi2_corr / denominator))
"""
    def _cramers_v(self, chi2: float, n: int, r: int, c: int) -> float:
        k = min(r, c)
        if n * (k - 1) <= 0:
            return 0.0
        return float(np.sqrt(chi2 / (n * (k - 1))))

    def _interpret_cramers_v(self, v: float, min_dim: int) -> dict:
        thresholds = {
            1: {'small': 0.10, 'medium': 0.30, 'large': 0.50},
            2: {'small': 0.07, 'medium': 0.21, 'large': 0.35},
            3: {'small': 0.06, 'medium': 0.17, 'large': 0.29},
        }
        t = thresholds.get(min_dim, thresholds[3])
        if v < t['small']:
            return {'strength': 'Muy débil',  'color': '#6c757d',
                    'description': 'No existe asociación práctica entre las variables.'}
        elif v < t['medium']:
            return {'strength': 'Débil',      'color': '#fd7e14',
                    'description': 'Existe una asociación débil entre las variables.'}
        elif v < t['large']:
            return {'strength': 'Moderada',   'color': '#0d6efd',
                    'description': 'Existe una asociación moderada entre las variables.'}
        else:
            return {'strength': 'Fuerte',     'color': '#198754',
                    'description': 'Existe una asociación fuerte entre las variables.'}

    def _interpret_pvalue(self, p: float, alpha: float = 0.05) -> dict:
        if p < alpha:
            return {
                'significant': True,
                'conclusion': (
                    f'Se rechaza H₀ (p = {p:.4f} < α = {alpha}). '
                    'Existe evidencia estadística significativa de asociación entre las variables.'
                )
            }
        return {
            'significant': False,
            'conclusion': (
                f'No se rechaza H₀ (p = {p:.4f} ≥ α = {alpha}). '
                'No existe evidencia estadística suficiente para afirmar asociación entre las variables.'
            )
        }

    def _validate_and_coerce(self, subset: pd.DataFrame, col1: str, col2: str,
                              auto_bin_numeric: bool):
        """
        Validates column types and coerces safely to categorical strings.
        Returns (coerced_subset, messages).
        """
        messages = []
        subset = subset.copy()

        for col in [col1, col2]:
            is_numeric = pd.api.types.is_numeric_dtype(subset[col])

            if is_numeric:
                unique_vals = subset[col].nunique()

                if unique_vals <= 10:
                    # Treat as coded categories (e.g. 1, 2, 3)
                    # Safe conversion: int if whole number, else str of float
                    def safe_int_str(x):
                        try:
                            if float(x) == int(float(x)):
                                return str(int(float(x)))
                            return str(x)
                        except (ValueError, TypeError):
                            return str(x)

                    subset[col] = subset[col].apply(safe_int_str).str.strip()
                    messages.append({
                        'type': 'info',
                        'text': (
                            f"La columna '{col}' es numérica con {unique_vals} valores únicos. "
                            "Se interpretó como variable categórica codificada."
                        )
                    })

                elif auto_bin_numeric:
                    binned = pd.qcut(subset[col], q=4, duplicates='drop')
                    subset[col] = binned.astype(str).str.strip()
                    messages.append({
                        'type': 'warning',
                        'text': (
                            f"La columna '{col}' es numérica continua ({unique_vals} valores únicos). "
                            "Se agrupó automáticamente en cuartiles."
                        )
                    })

                else:
                    raise ValueError(
                        f"La columna '{col}' es numérica continua ({unique_vals} valores únicos). "
                        "Chi-cuadrado requiere variables categóricas. "
                        "Agrúpala manualmente o activa la agrupación automática."
                    )
            else:
                # Categorical / object — clean only
                subset[col] = subset[col].astype(str).str.strip()

        # Final guard
        for col in [col1, col2]:
            if subset[col].nunique() < 2:
                raise ValueError(
                    f"La columna '{col}' tiene solo 1 categoría única tras la limpieza. "
                    "No es posible calcular Chi-cuadrado."
                )

        return subset, messages

    def _build_steps(self, contingency, expected, chi2, p, dof, n,
                     r, c, cramers, col1, col2, missing_count) -> list:

        steps = []

        # Step 1 — data info
        steps.append({
            'id': 'step1',
            'title': 'Paso 1 — Preparación de los datos',
            'type': 'info_table',
            'description': (
                'Se identifican las variables, se eliminan registros con datos faltantes '
                'y se verifica que ambas variables sean categóricas.'
            ),
            'table': {
                'headers': ['Parámetro', 'Valor'],
                'rows': [
                    ['Variable independiente (X)', col1],
                    ['Variable dependiente / target (Y)', col2],
                    ['N total de observaciones', str(n)],
                    ['Registros eliminados (NA)', str(missing_count)],
                    ['Categorías en X (filas r)', str(r)],
                    ['Categorías en Y (columnas c)', str(c)],
                ]
            }
        })

        # Step 2 — contingency table
        obs_rows = []
        for i, row_label in enumerate(contingency.index.tolist()):
            row = [str(row_label)]
            for val in contingency.values[i]:
                row.append(str(int(val)))
            row.append(str(int(contingency.sum(axis=1).iloc[i])))
            obs_rows.append(row)
        obs_rows.append(
            ['Total'] + [str(int(v)) for v in contingency.sum(axis=0).tolist()] + [str(n)]
        )

        steps.append({
            'id': 'step2',
            'title': 'Paso 2 — Tabla de contingencia (frecuencias observadas O<sub>ij</sub>)',
            'type': 'contingency',
            'description': (
                'Cada celda O<sub>ij</sub> contiene el conteo de casos que pertenecen '
                'simultáneamente a la categoría <i>i</i> de X y la categoría <i>j</i> de Y.'
            ),
            'table': {
                'headers': [''] + contingency.columns.tolist() + ['Total fila'],
                'rows': obs_rows,
                'total_row_idx': len(obs_rows) - 1
            }
        })

        # Step 3 — expected frequencies
        exp_rows = []
        for i, row_label in enumerate(contingency.index.tolist()):
            row = [str(row_label)]
            for j in range(c):
                ri = int(contingency.sum(axis=1).iloc[i])
                cj = int(contingency.sum(axis=0).iloc[j])
                e  = expected[i][j]
                row.append(f"({ri}×{cj})/{n} = {e:.2f}")
            exp_rows.append(row)

        steps.append({
            'id': 'step3',
            'title': 'Paso 3 — Frecuencias esperadas E<sub>ij</sub>',
            'type': 'formula_table',
            'formula': 'E<sub>ij</sub> = (Total fila<sub>i</sub> × Total col<sub>j</sub>) / N',
            'description': (
                'Representan lo que se esperaría si X e Y fueran completamente independientes. '
                'Supuesto clave: todas las celdas deben tener E<sub>ij</sub> ≥ 5.'
            ),
            'table': {
                'headers': [''] + contingency.columns.tolist(),
                'rows': exp_rows
            },
            'assumption': {
                'ok':         float((expected < 5).sum() / expected.size * 100) <= 20,
                'low_cells':  int((expected < 5).sum()),
                'total_cells':int(expected.size),
                'pct':        round(float((expected < 5).sum() / expected.size * 100), 1)
            }
        })

        # Step 4 — per-cell contributions
        cell_rows = []
        for i, row_label in enumerate(contingency.index.tolist()):
            row = [str(row_label)]
            for j in range(c):
                o     = int(contingency.values[i][j])
                e     = expected[i][j]
                contrib = (o - e) ** 2 / e
                row.append({
                    'formula': f"({o}−{e:.2f})²/{e:.2f}",
                    'value': round(contrib, 4)
                })
            cell_rows.append(row)

        steps.append({
            'id': 'step4',
            'title': 'Paso 4 — Contribuciones por celda (O<sub>ij</sub> − E<sub>ij</sub>)² / E<sub>ij</sub>',
            'type': 'contrib_table',
            'formula': 'Contribución<sub>ij</sub> = (O<sub>ij</sub> − E<sub>ij</sub>)² / E<sub>ij</sub>',
            'description': (
                'Celdas con mayor distancia entre O y E aportan más al estadístico. '
                'La suma de todas las contribuciones es χ².'
            ),
            'table': {
                'headers': [''] + contingency.columns.tolist(),
                'rows': cell_rows
            },
            'chi2_sum': round(float(chi2), 4)
        })

        # Step 5 — χ² statistic
        steps.append({
            'id': 'step5',
            'title': 'Paso 5 — Estadístico χ²',
            'type': 'formula_result',
            'formula': 'χ² = Σ<sub>ij</sub> (O<sub>ij</sub> − E<sub>ij</sub>)² / E<sub>ij</sub>',
            'description': 'Suma de todas las contribuciones de la tabla anterior.',
            'result': round(float(chi2), 4),
            'symbol': 'χ²'
        })

        # Step 6 — degrees of freedom
        steps.append({
            'id': 'step6',
            'title': 'Paso 6 — Grados de libertad (gl)',
            'type': 'formula_result',
            'formula': f'gl = (r − 1)(c − 1) = ({r} − 1)({c} − 1) = {r-1} × {c-1} = {dof}',
            'description': (
                f'Con una tabla de {r} filas × {c} columnas, los grados de libertad son {dof}. '
                'Representan cuántas celdas son libres de variar una vez fijados los totales marginales.'
            ),
            'result': dof,
            'symbol': 'gl'
        })

        # Step 7 — p-value & decision
        steps.append({
            'id': 'step7',
            'title': 'Paso 7 — Valor p y decisión estadística',
            'type': 'decision',
            'formula': f'p = P(χ²<sub>{dof}</sub> ≥ {round(chi2,4)}) = {round(p,6)}',
            'description': (
                f'Probabilidad de obtener χ² ≥ {round(chi2,4)} asumiendo independencia (H₀). '
                f'Se compara con el nivel de significancia α = 0.05.'
            ),
            'p_value':    round(float(p), 6),
            'chi2':       round(float(chi2), 4),
            'dof':        dof,
            'alpha':      0.05,
            'significant': bool(p < 0.05)
        })

        # Step 8 — Cramér's V
        min_dim  = min(r - 1, c - 1)
        v_interp = self._interpret_cramers_v(cramers, min_dim)
        phi2     = round(float(chi2) / n, 4)

        steps.append({
            'id': 'step8',
            'title': 'Paso 8 — V de Cramer',
            'type': 'cramers',
            'formula': 'V = √( φ²<sub>corr</sub> / min(r−1, c−1) )',
            'formula_numeric': f'V = √( {phi2} / {min_dim} ) ≈ {round(cramers, 4)}',
            'description': (
                'Medida de asociación estandarizada [0, 1]. '
                'Independiente del tamaño de la tabla y del tamaño muestral.'
            ),
            'value':          round(cramers, 4),
            'min_dim':        min_dim,
            'interpretation': v_interp
        })

        return steps

    # ── Public API ────────────────────────────────────────────────────────
    def run(self, col1: str, col2: str, auto_bin_numeric: bool = False) -> dict:

        if col1 not in self.df.columns or col2 not in self.df.columns:
            missing = [c for c in [col1, col2] if c not in self.df.columns]
            raise ValueError(f"Columna(s) no encontrada(s): {', '.join(missing)}")

        if col1 == col2:
            raise ValueError("Las dos columnas seleccionadas deben ser diferentes.")

        subset       = self.df[[col1, col2]].dropna()
        missing_count = len(self.df) - len(subset)

        if len(subset) < 5:
            raise ValueError('Se necesitan al menos 5 observaciones válidas.')

        subset, coerce_messages = self._validate_and_coerce(
            subset, col1, col2, auto_bin_numeric
        )

        contingency           = pd.crosstab(subset[col1], subset[col2])
        chi2, p, dof, expected = stats.chi2_contingency(contingency)

        n    = int(len(subset))
        r, c = contingency.shape
        cramers  = self._cramers_v(chi2, n, r, c)
        min_dim  = min(r - 1, c - 1)
        v_interp = self._interpret_cramers_v(cramers, min_dim)
        p_interp = self._interpret_pvalue(p)

        low_cells     = int((expected < 5).sum())
        low_cells_pct = round(float(low_cells / expected.size * 100), 1)

        ct_dict = {
            'index':       contingency.index.tolist(),
            'columns':     contingency.columns.tolist(),
            'values':      contingency.values.tolist(),
            'row_totals':  contingency.sum(axis=1).tolist(),
            'col_totals':  contingency.sum(axis=0).tolist(),
            'grand_total': n
        }

        exp_dict = {
            'index':   contingency.index.tolist(),
            'columns': contingency.columns.tolist(),
            'values':  [[round(float(v), 2) for v in row] for row in expected.tolist()]
        }

        ct_pct = contingency.div(contingency.sum(axis=1), axis=0) * 100
        ct_pct_dict = {
            'index':   ct_pct.index.tolist(),
            'columns': ct_pct.columns.tolist(),
            'values':  [[round(float(v), 1) for v in row] for row in ct_pct.values.tolist()]
        }

        dist_col1 = {str(k): int(v) for k, v in subset[col1].value_counts().items()}
        dist_col2 = {str(k): int(v) for k, v in subset[col2].value_counts().items()}

        steps = self._build_steps(
            contingency, expected, chi2, p, dof, n,
            r, c, cramers, col1, col2, missing_count
        )

        return {
            'success':  True,
            'messages': coerce_messages,
            'meta': {
                'col1': col1, 'col2': col2,
                'n': n, 'missing': missing_count,
                'rows': r, 'cols': c
            },
            'contingency':     ct_dict,
            'contingency_pct': ct_pct_dict,
            'expected':        exp_dict,
            'chi_square': {
                'statistic':          round(float(chi2), 4),
                'p_value':            round(float(p), 6),
                'dof':                int(dof),
                'low_expected_cells': low_cells,
                'low_expected_pct':   low_cells_pct,
                'warning':            low_cells_pct > 20
            },
            'cramers_v': {
                'value': round(cramers, 4),
                'min_dim': min_dim,
                'interpretation': v_interp
            },
            'hypothesis':    p_interp,
            'distributions': {'col1': dist_col1, 'col2': dist_col2},
            'steps':         steps
        }