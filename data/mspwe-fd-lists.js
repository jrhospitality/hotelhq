/* Golden Valley front desk operating checklists. Copied from
   checklist_templates 8, 9 and 10, with input types for the interactive
   demo checklist. No guest data, no credentials, and no real staff names. */
(function (root) {
  "use strict";
  root.MSPWE_FD_LISTS = [
  {
    "id": 8,
    "hotel": "MSPWE",
    "shift": "AM",
    "name_en": "Front Desk Shift Success List - AM",
    "name_es": "Lista de éxito del turno de recepción - AM",
    "items": [
      {
        "n": 1,
        "en": "Proper uniform and name tag",
        "es": "Uniforme adecuado y gafete con nombre"
      },
      {
        "n": 2,
        "en": "Count the cash drawer ($300 starting balance) and enter the amount in the HotelHQ drawer count",
        "es": "Cuenta la caja ($300 de saldo inicial) y anota el monto en la cuenta de caja en HotelHQ",
        "type": "amount",
        "count": "start",
        "expected": 300,
        "photo": "required",
        "required": true,
        "through": "2026-12-31"
      },
      {
        "n": 3,
        "en": "Log into the Front Desk email and keep it open",
        "es": "Inicia sesión en el correo de recepción y mantenlo abierto"
      },
      {
        "n": 4,
        "en": "Enter all day-use and third-party reservations",
        "es": "Ingresa todas las reservaciones de uso por día y de terceros",
        "type": "number",
        "unit": "reservations",
        "unit_en": "reservations entered",
        "unit_es": "reservaciones ingresadas",
        "required": true
      },
      {
        "n": 5,
        "en": "Log into Kipsu, respond to all guest messages, and keep it open",
        "es": "Inicia sesión en Kipsu, responde todos los mensajes de huéspedes y mantenlo abierto"
      },
      {
        "n": 6,
        "en": "Log into Concerto: review guest scores, survey feedback, follow-ups, and IHG Rewards enrollments",
        "es": "Inicia sesión en Concerto: revisa calificaciones de huéspedes, comentarios de encuestas, seguimientos e inscripciones a IHG Rewards"
      },
      {
        "n": 7,
        "en": "Log into IHG University: check required training and Climb missions",
        "es": "Inicia sesión en IHG University: revisa la capacitación requerida y las misiones de Climb"
      },
      {
        "n": 8,
        "en": "Review all OOS/OOO rooms, communicate status updates to maintenance, and follow up as needed",
        "es": "Revisa todas las habitaciones OOS/OOO, comunica los cambios de estado a mantenimiento y da seguimiento según sea necesario",
        "type": "number",
        "unit": "rooms",
        "unit_en": "OOS/OOO rooms",
        "unit_es": "habitaciones OOS/OOO",
        "required": true
      },
      {
        "n": 9,
        "en": "Assign arrivals based on guest requests, stay preferences, and room requirements",
        "es": "Asigna las llegadas según las solicitudes, preferencias de estancia y requisitos de habitación del huésped",
        "type": "number",
        "unit": "arrivals",
        "unit_en": "arrivals assigned",
        "unit_es": "llegadas asignadas",
        "required": true
      },
      {
        "n": 10,
        "en": "Pre-block teams and group reservations together",
        "es": "Prebloquea juntos a los equipos y las reservaciones de grupo"
      },
      {
        "n": 11,
        "en": "Upgrade Diamond/Platinum Elite members when appropriate rooms are available",
        "es": "Mejora la habitación de miembros Diamond/Platinum Elite cuando haya habitaciones adecuadas disponibles",
        "type": "number",
        "unit": "upgrades",
        "unit_en": "upgrades given",
        "unit_es": "mejoras hechas",
        "required": true
      },
      {
        "n": 12,
        "en": "Run the Authorized Payment Report: Reports → HotelKey → Authorized Payment",
        "es": "Corre el reporte de pagos autorizados: Reports → HotelKey → Authorized Payment"
      },
      {
        "n": 13,
        "en": "Review low-fund and potential-decline reservations",
        "es": "Revisa las reservaciones con fondos bajos o posible rechazo",
        "type": "number",
        "unit": "reservations",
        "unit_en": "low-fund or decline-risk reservations",
        "unit_es": "reservaciones con fondos bajos o riesgo de rechazo",
        "required": true
      },
      {
        "n": 14,
        "en": "Early check-in before 1 PM: the guest must be an IHG Rewards member; if not, offer enrollment before honoring early check-in",
        "es": "Check-in temprano antes de la 1 PM: el huésped debe ser miembro de IHG Rewards; si no lo es, ofrece la inscripción antes de aceptar el check-in temprano"
      },
      {
        "n": 15,
        "en": "Authorize cards with low available funds or potential declines",
        "es": "Autoriza las tarjetas con fondos bajos o posible rechazo"
      },
      {
        "n": 16,
        "en": "Declined card → contact the guest immediately",
        "es": "Tarjeta rechazada → contacta al huésped de inmediato"
      },
      {
        "n": 17,
        "en": "Verify the card on file is the intended payment card",
        "es": "Verifica que la tarjeta registrada sea la tarjeta de pago correcta"
      },
      {
        "n": 18,
        "en": "If using another card, obtain one with sufficient available funds",
        "es": "Si se usa otra tarjeta, obtén una con fondos suficientes"
      },
      {
        "n": 19,
        "en": "If payment cannot be collected: document the issue, follow hotel procedure for room access when appropriate, and leave detailed notes",
        "es": "Si no se puede cobrar: documenta el problema, sigue el procedimiento del hotel para el acceso a la habitación cuando corresponda y deja notas detalladas"
      },
      {
        "n": 20,
        "en": "If the guest cannot be reached, notify a manager for next steps",
        "es": "Si no se puede contactar al huésped, avisa a un gerente para los siguientes pasos"
      },
      {
        "n": 21,
        "en": "Sold-out days: ensure all reservations are charged or authorized as required",
        "es": "Días con ocupación completa: asegúrate de que todas las reservaciones estén cobradas o autorizadas según se requiera"
      },
      {
        "n": 22,
        "en": "Sold-out days: decline → contact guest → verify card → request a valid card if needed",
        "es": "Días con ocupación completa: rechazo → contacta al huésped → verifica la tarjeta → pide una tarjeta válida si es necesario"
      },
      {
        "n": 23,
        "en": "Sold-out days: guest unreachable → notify a manager for instructions",
        "es": "Días con ocupación completa: huésped sin contacto → avisa a un gerente para recibir instrucciones"
      },
      {
        "n": 24,
        "en": "Sold-out days: charge all eligible prepaid third-party reservations per hotel procedure",
        "es": "Días con ocupación completa: cobra todas las reservaciones prepagadas de terceros que correspondan según el procedimiento del hotel"
      },
      {
        "n": 25,
        "en": "11:00 AM: run the Due Out Report and give it to Housekeeping",
        "es": "11:00 AM: corre el reporte de salidas (Due Out) y entrégalo a ama de llaves",
        "type": "number",
        "unit": "due_outs",
        "unit_en": "due-outs on the report",
        "unit_es": "salidas en el reporte",
        "required": true
      },
      {
        "n": 26,
        "en": "Wait for room-status updates before completing checkouts",
        "es": "Espera las actualizaciones del estado de las habitaciones antes de completar los check-outs"
      },
      {
        "n": 27,
        "en": "If a guest remains in the room → call the room → call the reservation phone if needed",
        "es": "Si el huésped sigue en la habitación → llama a la habitación → llama al teléfono de la reservación si es necesario"
      },
      {
        "n": 28,
        "en": "Confirm checkout or late checkout and document the information",
        "es": "Confirma el check-out o el check-out tardío y documenta la información"
      },
      {
        "n": 29,
        "en": "CLC Portal: complete all required checkouts",
        "es": "Portal CLC: completa todos los check-outs requeridos"
      },
      {
        "n": 30,
        "en": "12:00 PM: follow up with Housekeeping on remaining due-outs",
        "es": "12:00 PM: da seguimiento con ama de llaves a las salidas pendientes",
        "type": "number",
        "unit": "due_outs",
        "unit_en": "remaining due-outs",
        "unit_es": "salidas pendientes",
        "required": true
      },
      {
        "n": 31,
        "en": "Continue follow-up until addressed or properly documented",
        "es": "Continúa el seguimiento hasta que se resuelva o quede bien documentado"
      },
      {
        "n": 32,
        "en": "Pantry: restock water, soda, chips, candy, and other snacks",
        "es": "Despensa: reabastece agua, refrescos, papitas, dulces y otros bocadillos"
      },
      {
        "n": 33,
        "en": "Notify a manager when pantry inventory is running low",
        "es": "Avisa a un gerente cuando el inventario de la despensa esté bajo"
      },
      {
        "n": 34,
        "en": "Room keys: restock keys and key packets",
        "es": "Llaves: reabastece llaves y sobres de llaves",
        "type": "number",
        "unit": "packets",
        "unit_en": "key packets restocked",
        "unit_es": "sobres de llaves reabastecidos",
        "required": true
      },
      {
        "n": 35,
        "en": "Notify a manager when opening the last box of keys",
        "es": "Avisa a un gerente al abrir la última caja de llaves"
      },
      {
        "n": 36,
        "en": "Welcome bags: prepare bags and monitor supplies",
        "es": "Bolsas de bienvenida: prepara las bolsas y vigila los suministros",
        "type": "number",
        "unit": "bags",
        "unit_en": "welcome bags prepared",
        "unit_es": "bolsas de bienvenida preparadas",
        "required": true
      },
      {
        "n": 37,
        "en": "Notify a manager when welcome-bag supplies are running low",
        "es": "Avisa a un gerente cuando los suministros de bolsas de bienvenida estén bajos"
      },
      {
        "n": 38,
        "en": "Count the cash drawer, enter the amount in the HotelHQ drawer count, and close out the shift",
        "es": "Cuenta la caja, anota el monto en la cuenta de caja en HotelHQ y cierra el turno",
        "type": "amount",
        "count": "end",
        "expected": 300,
        "photo": "required",
        "required": true,
        "through": "2026-12-31"
      },
      {
        "n": 39,
        "en": "Include important information in the daily communication email",
        "es": "Incluye la información importante en el correo de comunicación diaria"
      },
      {
        "n": 40,
        "en": "Verify all guest messages are addressed or communicated",
        "es": "Verifica que todos los mensajes de huéspedes estén atendidos o comunicados"
      },
      {
        "n": 41,
        "en": "Verify payment issues are documented or communicated",
        "es": "Verifica que los problemas de pago estén documentados o comunicados"
      },
      {
        "n": 42,
        "en": "Verify room-status issues are communicated",
        "es": "Verifica que los problemas de estado de habitaciones estén comunicados"
      },
      {
        "n": 43,
        "en": "Document outstanding reservations, due-outs, payment problems, and guest issues for the next shift",
        "es": "Documenta reservaciones pendientes, salidas, problemas de pago y problemas de huéspedes para el siguiente turno",
        "type": "text",
        "hint_en": "Pass-on for the next shift (write None if all clear)",
        "hint_es": "Pass-On para el siguiente turno (escribe Ninguno si no hay novedades)",
        "required": true
      },
      {
        "n": 44,
        "en": "Notify a manager of unresolved payment issues when the guest cannot be reached",
        "es": "Avisa a un gerente de problemas de pago sin resolver cuando no se pueda contactar al huésped"
      }
    ]
  },
  {
    "id": 9,
    "hotel": "MSPWE",
    "shift": "PM",
    "name_en": "Front Desk Shift Success List - PM",
    "name_es": "Lista de éxito del turno de recepción - PM",
    "items": [
      {
        "n": 1,
        "en": "Proper uniform and name tag",
        "es": "Uniforme adecuado y gafete con nombre"
      },
      {
        "n": 2,
        "en": "Count the cash drawer ($300.00) and enter the amount in the HotelHQ drawer count",
        "es": "Cuenta la caja ($300.00) y anota el monto en la cuenta de caja en HotelHQ",
        "type": "amount",
        "count": "start",
        "expected": 300,
        "photo": "required",
        "required": true,
        "through": "2026-12-31"
      },
      {
        "n": 3,
        "en": "If the drawer is not $300 at the start of shift, notify a manager immediately",
        "es": "Si la caja no tiene $300 al inicio del turno, avisa a un gerente de inmediato",
        "through": "2026-12-31"
      },
      {
        "n": 4,
        "en": "Log into the FD email and check it throughout the shift",
        "es": "Inicia sesión en el correo de recepción y revísalo durante todo el turno"
      },
      {
        "n": 5,
        "en": "Log into Kipsu, respond to guest messages, and keep it open",
        "es": "Inicia sesión en Kipsu, responde los mensajes de huéspedes y mantenlo abierto"
      },
      {
        "n": 6,
        "en": "Read the HotelHQ Shift Notes and start the PM shift note",
        "es": "Lee las Notas de turno en HotelHQ y empieza la nota del turno PM"
      },
      {
        "n": 7,
        "en": "Verify routing is correct for third-party and IHG Rewards reservations",
        "es": "Verifica que el routing sea correcto en las reservaciones de terceros y de IHG Rewards"
      },
      {
        "n": 8,
        "en": "Log into IHG Climb and complete outstanding missions",
        "es": "Inicia sesión en IHG Climb y completa las misiones pendientes"
      },
      {
        "n": 9,
        "en": "Submit Green Stay points for qualifying IHG members and record them in HotelHQ Shift Notes",
        "es": "Envía los puntos Green Stay de los miembros IHG que califiquen y anótalos en las Notas de turno de HotelHQ",
        "type": "number",
        "unit": "members",
        "unit_en": "Green Stay submissions",
        "unit_es": "envíos de Green Stay",
        "required": true
      },
      {
        "n": 10,
        "en": "Enter guest and Housekeeping work orders in HotelHQ as maintenance work orders",
        "es": "Registra en HotelHQ las solicitudes de huéspedes y de ama de llaves como órdenes de trabajo de mantenimiento",
        "type": "number",
        "unit": "work_orders",
        "unit_en": "work orders entered",
        "unit_es": "órdenes de trabajo ingresadas",
        "required": true
      },
      {
        "n": 11,
        "en": "Sold-out days: ensure all reservations are charged or authorized as required",
        "es": "Días con ocupación completa: asegúrate de que todas las reservaciones estén cobradas o autorizadas según se requiera"
      },
      {
        "n": 12,
        "en": "Sold-out days: declined card → contact the guest and verify the payment card",
        "es": "Días con ocupación completa: tarjeta rechazada → contacta al huésped y verifica la tarjeta de pago"
      },
      {
        "n": 13,
        "en": "Sold-out days: request a valid card with sufficient available funds if needed",
        "es": "Días con ocupación completa: pide una tarjeta válida con fondos suficientes si es necesario"
      },
      {
        "n": 14,
        "en": "Sold-out days: guest unreachable → notify a manager for next-step instructions",
        "es": "Días con ocupación completa: huésped sin contacto → avisa a un gerente para recibir instrucciones"
      },
      {
        "n": 15,
        "en": "Sold-out days: charge all eligible third-party reservations per hotel procedures",
        "es": "Días con ocupación completa: cobra todas las reservaciones de terceros que correspondan según los procedimientos del hotel"
      },
      {
        "n": 16,
        "en": "Ensure all due-outs are completed",
        "es": "Asegúrate de que todas las salidas estén completadas",
        "type": "number",
        "unit": "due_outs",
        "unit_en": "due-outs completed",
        "unit_es": "salidas completadas",
        "required": true
      },
      {
        "n": 17,
        "en": "Check house inventory and verify room types are not oversold",
        "es": "Revisa el inventario de habitaciones y verifica que ningún tipo de habitación esté sobrevendido",
        "type": "number",
        "unit": "oversold",
        "unit_en": "room types oversold",
        "unit_es": "tipos de habitación sobrevendidos",
        "required": true
      },
      {
        "n": 18,
        "en": "Follow up with Housekeeping on incomplete due-outs",
        "es": "Da seguimiento con ama de llaves a las salidas incompletas",
        "type": "number",
        "unit": "due_outs",
        "unit_en": "incomplete due-outs",
        "unit_es": "salidas incompletas",
        "required": true
      },
      {
        "n": 19,
        "en": "Check with Housekeeping on rooms still dirty after 3:00 PM",
        "es": "Consulta con ama de llaves sobre las habitaciones que sigan sucias después de las 3:00 PM",
        "type": "number",
        "unit": "rooms",
        "unit_en": "rooms still dirty after 3:00 PM",
        "unit_es": "habitaciones sucias después de las 3:00 PM",
        "required": true
      },
      {
        "n": 20,
        "en": "Follow up on rooms needing cleaning, inspection, or release for sale",
        "es": "Da seguimiento a las habitaciones que necesitan limpieza, inspección o liberarse para la venta"
      },
      {
        "n": 21,
        "en": "Before Housekeeping leaves, ask for any extra evening supplies needed at the desk (soap, toilet paper, etc.)",
        "es": "Antes de que se vaya ama de llaves, pide los suministros extra que se necesiten en recepción para la noche (jabón, papel higiénico, etc.)"
      },
      {
        "n": 22,
        "en": "Count the cash drawer back to $300.00 and enter the amount in the HotelHQ drawer count",
        "es": "Deja la caja de nuevo en $300.00 y anota el monto en la cuenta de caja en HotelHQ",
        "type": "amount",
        "count": "end",
        "expected": 300,
        "photo": "required",
        "required": true,
        "through": "2026-12-31"
      },
      {
        "n": 23,
        "en": "Enter the cash drop amount in the HotelHQ drawer count",
        "es": "Anota el monto del depósito de efectivo en la cuenta de caja en HotelHQ",
        "type": "amount",
        "count": "drop",
        "photo": "if_positive",
        "required": true,
        "through": "2026-12-31"
      },
      {
        "n": 24,
        "en": "Complete and post the shift pass-on in HotelHQ Shift Notes",
        "es": "Completa y publica el Pass-On del turno en las Notas de turno de HotelHQ"
      },
      {
        "n": 25,
        "en": "Clean and keep the Front Desk tidy",
        "es": "Limpia y mantén ordenada la recepción"
      },
      {
        "n": 26,
        "en": "Stock the Suite Shop",
        "es": "Surte la Suite Shop"
      },
      {
        "n": 27,
        "en": "Create key card wallets",
        "es": "Prepara los sobres de tarjetas llave",
        "type": "number",
        "unit": "wallets",
        "unit_en": "key card wallets created",
        "unit_es": "sobres de tarjetas llave preparados",
        "required": true
      },
      {
        "n": 28,
        "en": "Print parking passes",
        "es": "Imprime los pases de estacionamiento",
        "type": "number",
        "unit": "passes",
        "unit_en": "parking passes printed",
        "unit_es": "pases de estacionamiento impresos",
        "required": true
      },
      {
        "n": 29,
        "en": "Write the Wi-Fi code on required materials",
        "es": "Escribe el código de Wi-Fi en los materiales requeridos"
      },
      {
        "n": 30,
        "en": "Record end-of-shift notes: guest/reservation, housekeeping/room, sold-out/payment, and other issues",
        "es": "Anota las notas de fin de turno: huéspedes/reservaciones, ama de llaves/habitaciones, ocupación completa/pagos y otros asuntos",
        "type": "text",
        "hint_en": "End-of-shift notes (write None if all clear)",
        "hint_es": "Notas de fin de turno (escribe Ninguno si no hay novedades)",
        "required": true
      }
    ]
  },
  {
    "id": 10,
    "hotel": "MSPWE",
    "shift": "Night Audit",
    "name_en": "Night Audit Success List",
    "name_es": "Lista de éxito de la auditoría nocturna",
    "items": [
      {
        "n": 1,
        "en": "Arrive in full uniform with name tag",
        "es": "Llega con el uniforme completo y el gafete con nombre"
      },
      {
        "n": 2,
        "en": "Count the cash drawer, verify the balance is $300.00, and enter the amount in the HotelHQ drawer count",
        "es": "Cuenta la caja, verifica que el saldo sea $300.00 y anota el monto en la cuenta de caja en HotelHQ",
        "type": "amount",
        "count": "start",
        "expected": 300,
        "photo": "required",
        "required": true,
        "through": "2026-12-31"
      },
      {
        "n": 3,
        "en": "Drop overages according to procedure and enter the cash drop amount in the HotelHQ drawer count",
        "es": "Deposita los sobrantes según el procedimiento y anota el monto del depósito en la cuenta de caja en HotelHQ",
        "type": "amount",
        "count": "drop",
        "photo": "if_positive",
        "required": true,
        "through": "2026-12-31"
      },
      {
        "n": 4,
        "en": "Log into systems: HotelKey, FD Email, Kipsu, and Concerto",
        "es": "Inicia sesión en los sistemas: HotelKey, correo de recepción, Kipsu y Concerto"
      },
      {
        "n": 5,
        "en": "Read the HotelHQ Shift Notes and add updates throughout the shift",
        "es": "Lee las Notas de turno en HotelHQ y agrega novedades durante el turno"
      },
      {
        "n": 6,
        "en": "Monitor Kipsu and respond to guest requests within 5 minutes whenever possible",
        "es": "Vigila Kipsu y responde las solicitudes de huéspedes en menos de 5 minutos siempre que sea posible"
      },
      {
        "n": 7,
        "en": "Check new Concerto guest surveys and scores. Do not respond",
        "es": "Revisa las nuevas encuestas y calificaciones de huéspedes en Concerto. No respondas"
      },
      {
        "n": 8,
        "en": "Review all arrivals",
        "es": "Revisa todas las llegadas",
        "type": "number",
        "unit": "arrivals",
        "unit_en": "arrivals reviewed",
        "unit_es": "llegadas revisadas",
        "required": true
      },
      {
        "n": 9,
        "en": "Assign rooms when possible",
        "es": "Asigna habitaciones cuando sea posible",
        "type": "number",
        "unit": "rooms",
        "unit_en": "rooms assigned",
        "unit_es": "habitaciones asignadas",
        "required": true
      },
      {
        "n": 10,
        "en": "Run credit cards for payment authorization",
        "es": "Pasa las tarjetas de crédito para autorizar el pago"
      },
      {
        "n": 11,
        "en": "If a card declines before arrival and the reservation cannot be secured, cancel per hotel policy",
        "es": "Si una tarjeta es rechazada antes de la llegada y no se puede garantizar la reservación, cancélala según la política del hotel"
      },
      {
        "n": 12,
        "en": "11:30 PM pool: ensure guests have exited, collect towels, wash/dry/fold towels for 7 AM, restock towels, and straighten the area",
        "es": "11:30 PM alberca: asegúrate de que los huéspedes hayan salido, recoge las toallas, lava/seca/dobla toallas para las 7 AM, reabastece toallas y ordena el área"
      },
      {
        "n": 13,
        "en": "11:30 PM pantry: restock as needed",
        "es": "11:30 PM despensa: reabastece según sea necesario"
      },
      {
        "n": 14,
        "en": "11:30 PM full property walkthrough: secure exterior doors, check for open guest-room doors, and report issues immediately (preferably before the second shift leaves)",
        "es": "11:30 PM recorrido completo de la propiedad: asegura las puertas exteriores, revisa si hay puertas de habitaciones abiertas y reporta problemas de inmediato (de preferencia antes de que se vaya el segundo turno)"
      },
      {
        "n": 15,
        "en": "2:00 AM: check in remaining arrivals",
        "es": "2:00 AM: haz el check-in de las llegadas restantes",
        "type": "number",
        "unit": "arrivals",
        "unit_en": "remaining arrivals checked in",
        "unit_es": "llegadas restantes con check-in",
        "required": true
      },
      {
        "n": 16,
        "en": "Cancel reservations without payment according to policy",
        "es": "Cancela las reservaciones sin pago según la política"
      },
      {
        "n": 17,
        "en": "Run the Night Audit in HotelKey: click Night Audit → follow all prompts until complete",
        "es": "Corre la auditoría nocturna en HotelKey: haz clic en Night Audit → sigue todas las indicaciones hasta terminar"
      },
      {
        "n": 18,
        "en": "If you cannot resolve a system problem, contact HotelKey Support: 206-208-8498",
        "es": "Si no puedes resolver un problema del sistema, llama al soporte de HotelKey: 206-208-8498"
      },
      {
        "n": 19,
        "en": "Log no-shows in HotelHQ Shift Notes for AM shift and Housekeeping follow-up",
        "es": "Registra los no-shows en las Notas de turno de HotelHQ para el seguimiento del turno AM y de ama de llaves",
        "type": "number",
        "unit": "no_shows",
        "unit_en": "no-shows logged",
        "unit_es": "no-shows registrados",
        "required": true
      },
      {
        "n": 20,
        "en": "In-house: review all in-house reservations and verify sufficient authorization",
        "es": "Huéspedes en casa: revisa todas las reservaciones en casa y verifica que tengan autorización suficiente"
      },
      {
        "n": 21,
        "en": "In-house: authorize additional funds when needed",
        "es": "Huéspedes en casa: autoriza fondos adicionales cuando sea necesario"
      },
      {
        "n": 22,
        "en": "In-house: declined card → create a HotelHQ task for the morning shift",
        "es": "Huéspedes en casa: tarjeta rechazada → crea una tarea en HotelHQ para el turno de la mañana"
      },
      {
        "n": 23,
        "en": "Next-day arrivals: assign rooms when vacant clean rooms are available and the hotel was not sold out",
        "es": "Llegadas del día siguiente: asigna habitaciones cuando haya habitaciones vacías y limpias y el hotel no haya tenido ocupación completa",
        "type": "number",
        "unit": "arrivals",
        "unit_en": "next-day arrivals assigned",
        "unit_es": "llegadas del día siguiente asignadas",
        "required": true
      },
      {
        "n": 24,
        "en": "Third-party reservations: charge all prepaid third-party reservations",
        "es": "Reservaciones de terceros: cobra todas las reservaciones prepagadas de terceros"
      },
      {
        "n": 25,
        "en": "Third-party reservations: document issues in HotelHQ Shift Notes",
        "es": "Reservaciones de terceros: documenta los problemas en las Notas de turno de HotelHQ"
      },
      {
        "n": 26,
        "en": "Check IHG Climb and complete new tasks and notifications",
        "es": "Revisa IHG Climb y completa las tareas y notificaciones nuevas"
      },
      {
        "n": 27,
        "en": "Check IHG University for new training updates and complete as needed",
        "es": "Revisa IHG University por capacitaciones nuevas y complétalas según sea necesario"
      },
      {
        "n": 28,
        "en": "Straighten the lobby",
        "es": "Ordena el lobby"
      },
      {
        "n": 29,
        "en": "Organize the breakfast area for the breakfast team",
        "es": "Organiza el área de desayuno para el equipo de desayuno"
      },
      {
        "n": 30,
        "en": "Clean and organize the front desk",
        "es": "Limpia y organiza la recepción"
      },
      {
        "n": 31,
        "en": "Update HotelHQ Shift Notes with important pass-on information",
        "es": "Actualiza las Notas de turno de HotelHQ con la información importante del Pass-On"
      },
      {
        "n": 32,
        "en": "Verify all assigned tasks are complete",
        "es": "Verifica que todas las tareas asignadas estén completas"
      },
      {
        "n": 33,
        "en": "Count the cash drawer back to $300.00 and enter the amount in the HotelHQ drawer count",
        "es": "Deja la caja de nuevo en $300.00 y anota el monto en la cuenta de caja en HotelHQ",
        "type": "amount",
        "count": "end",
        "expected": 300,
        "photo": "required",
        "required": true,
        "through": "2026-12-31"
      },
      {
        "n": 34,
        "en": "Note any issues that occurred during the shift",
        "es": "Anota cualquier problema que haya ocurrido durante el turno",
        "type": "text",
        "hint_en": "Issues from the shift (write None if all clear)",
        "hint_es": "Problemas del turno (escribe Ninguno si no hay novedades)",
        "required": true
      }
    ]
  }
];
})(typeof window !== "undefined" ? window : globalThis);
