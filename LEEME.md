# Web del I Torneo de Pickleball · Open Marratxí

Qué hace:
- **Inscripción** de parejas (con horarios que les van bien/mal) → se guarda en Supabase.
- **El cuadro empieza vacío**: cada pareja que se inscribe entra sola en la primera plaza libre (Grupo A, luego B, C y D). A partir de la pareja 13 queda en lista de espera.
- **Zona organizador** (enlace al final de la página): ves las inscripciones, las descargas en CSV y **cambias las parejas de sitio** a tu gusto (o sorteas al azar).
- **Cuadros**: fase de grupos (todos contra todos), cuartos, semifinales y final, con hora y pista. Los ve cualquiera con el enlace.
- **Resultados**: se anotan con una contraseña. Al guardar, la web calcula la clasificación, avanza de ronda y dice a cada pareja cuándo y contra quién juega.

## Publicarla (unos 15 minutos)

1. **Supabase**: crea un proyecto → *SQL Editor* → pega el contenido de `supabase/schema.sql` → *Run*.
   En *Project Settings → API* copia la **Project URL** y la clave **secreta** (`service_role`). Esa clave NO se comparte con nadie.
2. **GitHub**: crea un repositorio privado y sube TODO el contenido de esta carpeta (`api`, `public`, `supabase`, `package.json`, `vercel.json`).
3. **Vercel**: *Add New → Project* → elige el repositorio (Framework: *Other*) y, antes de desplegar, añade en *Environment Variables*:
   | Nombre | Valor |
   |---|---|
   | `SUPABASE_URL` | la Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | la clave secreta |
   | `RESULTS_PASSWORD` | `1234` (la que se da a los jugadores) |
   | `ORGANIZER_PASSWORD` | una contraseña SOLO tuya (no uses 1234) |
4. *Deploy*. Ese enlace es el que pones en Instagram.

## Día a día
1. Se abren las inscripciones: las parejas aparecen en el cuadro según se apuntan. Entras en **Zona organizador** para ver sus datos.
2. Si quieres cambiar algo, en *Cuadro* elige otra pareja en una plaza (si ya estaba colocada en otra, se intercambian). Mover parejas borra los resultados de los grupos afectados y de las eliminatorias. También puedes **Sortear al azar** o **Vaciar cuadro**.
3. Das la contraseña de resultados a los jugadores; cada pareja anota su marcador.
4. Para cambiar contraseñas: Vercel → Settings → Environment Variables → editar → *Redeploy*.

## Ajustes rápidos
Hora de inicio, minutos por partido, descanso y número de pistas están al principio de `public/tournament.js` (bloque `CFG`).

## Seguridad: lo que conviene saber
- Teléfonos y correos **no son públicos**: solo salen por la zona organizador.
- Una contraseña de 4 cifras se puede adivinar probando (hay solo 10.000 combinaciones). Para el torneo vale, pero si prefieres más seguridad pon una más larga en `RESULTS_PASSWORD`. Cada corrección queda guardada solo como último marcador (no hay historial).
- Como se recogen datos personales, añade una nota de privacidad con vuestros datos de contacto como responsables.

## Límites de esta primera versión
- Un solo cuadro de 12 parejas (4 grupos de 3), sin separar categorías. Varias categorías a la vez, otro número de parejas o usar los horarios marcados en la inscripción para ordenar los partidos serían las siguientes mejoras.
- Desempates de grupo: victorias → diferencia de puntos → puntos a favor.
