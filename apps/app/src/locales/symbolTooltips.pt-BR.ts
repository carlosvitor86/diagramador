import type { SymbolTooltipId } from './symbolTooltips.nl-BE'

/**
 * Tooltips em Português Brasileiro para a biblioteca de símbolos.
 * Mantém uma frase curta que agrega contexto além do nome.
 */
export const symbolTooltipsPtBR = {
  // Rede e Aterramento
  mains: 'Alimentação proveniente da rede elétrica.',
  backup_feed: 'Alimentação de reserva ou emergência.',
  earthing: 'Ponto de aterramento da instalação.',
  earthing_separator: 'Ponto de aterramento seccionável (haste de medição).',
  panel_distribution: 'Quadro de distribuição elétrica.',
  junction_box: 'Caixa de passagem ou de derivação.',
  junction_panel: 'Quadro de passagem; não contém dispositivos de proteção.',
  terminal_strip: 'Régua de bornes ou conector de ligação.',

  // Proteção
  mcb: 'Disjuntor termomagnético contra sobrecarga e curto-circuito.',
  rcd: 'Interruptor diferencial residual (DR) contra fuga à terra.',
  rcbo: 'Disjuntor diferencial residual (DR conjugado).',
  fuse: 'Fusível para proteção contra sobrecorrente.',
  spd: 'Dispositivo de proteção contra surtos (DPS) e descargas atmosféricas.',
  rotating_switch: 'Chave rotativa ou seccionadora sob carga.',
  source_changeover: 'Chave reversora entre rede, reserva ou outras fontes.',

  // Tomadas
  socket_gnd_child: 'Tomada com aterramento e proteção infantil.',
  double_socket_gnd_child: 'Tomada dupla com aterramento e proteção infantil.',
  modular_socket: 'Tomada modular em quadro, não exibida na planta de situação.',
  socket_child: 'Tomada com proteção infantil, sem aterramento.',
  double_socket_child: 'Tomada dupla com proteção infantil, sem aterramento.',

  // Interruptores e comandos
  switch: 'Interruptor simples (liga/desliga).',
  switch_1p_twoway: 'Interruptor paralelo (three-way) para comando de dois pontos.',
  switch_cross: 'Interruptor intermediário (four-way) para três ou mais pontos.',
  switch_dimmer: 'Dimmer para regular a intensidade da iluminação.',
  switch_1p_changeover: 'Interruptor comutador entre dois circuitos.',
  switch_shutter: 'Comando sobe/desce para persianas ou estores.',
  switch_1p_pull: 'Interruptor de cordão, geralmente instalado no teto.',
  light_sensor: 'Relé fotoelétrico que aciona a iluminação ao escurecer.',
  contact: 'Contato seco, por exemplo entrada para automação residencial.',
  switch_impulse: 'Pulsador ou botão de impulso para telerruptor ou domótica.',
  motion_detector: 'Sensor de presença que aciona um circuito.',
  smoke_detector: 'Detector de fumaça, gás, calor ou incêndio; selecione o tipo nas propriedades.',
  relay: 'Relé para acionamento de um circuito.',

  // Iluminação
  light_point: 'Ponto de luz geral ou luminária.',
  light_spot: 'Spot ou iluminação direcional.',
  light_led: 'Luminária LED ou iluminação em LED.',
  light_fluorescent: 'Iluminação fluorescente ou tubular.',

  // Equipamentos fixos
  stove: 'Fogão ou cooktop elétrico.',
  oven: 'Forno elétrico fixo.',
  washer: 'Máquina de lavar roupa como equipamento fixo.',
  dryer: 'Secadora de roupas.',
  dishwasher: 'Lava-louças como equipamento fixo.',
  freezer: 'Freezer fixo.',
  fridge: 'Geladeira fixa.',
  microwave: 'Forno micro-ondas fixo.',
  door_lock: 'Fechadura elétrica ou controle de acesso.',
  ev: 'Ponto de recarga para veículo elétrico.',
  motor: 'Motor ou bomba elétrica fixa.',
  fixed_appliance_generic: 'Equipamento fixo genérico sem símbolo específico.',

  // Climatização (HVAC)
  boiler: 'Aquecedor elétrico de acumulação (boiler) para água quente.',
  heating: 'Aquecedor elétrico ambiente ou convector.',
  ventilation: 'Unidade de ventilação ou exaustão mecânica.',
  furnace_heatpump: 'Bomba de calor como fonte térmica.',
  furnace_gas: 'Caldeira ou aquecimento a gás.',
  furnace_oil: 'Caldeira a óleo como fonte térmica.',
  furnace_pellets: 'Aquecedor a pellets ou caldeira a combustível sólido.',
  furnace: 'Fonte de climatização (HVAC) genérica; configure manualmente.',

  // Sinalização sonora
  buzzer: 'Cigarra ou besouro para sinalização acústica.',
  bell: 'Campainha elétrica.',
  horn: 'Buzina ou sinalizador acústico potente.',
  siren: 'Sirene para alarme ou sinal de emergência.',

  // Domótica / medição / conversão / notas
  domotica: 'Módulo ou controlador de domótica no diagrama.',
  domotica_horizontal: 'Módulo de domótica desenhado na horizontal, com alimentação embaixo e saídas em cima.',
  energy_meter: 'Medidor de energia ou medidor de kWh.',
  transformer: 'Transformador para alteração de tensão.',
  rectifier: 'Retificador de corrente alternada (CA) para contínua (CC).',
  inverter: 'Inversor de CC para CA. Adequado para painéis solares e baterias.',
  dc_dc_converter: 'Conversor CC-CC, adequado para uso direto entre painéis solares e baterias.',
  dc_bus: 'Barramento de distribuição CC para derivação de circuitos CC.',
  solar_panel: 'Arranjo fotovoltaico ou painel solar em CC.',
  battery: 'Armazenamento em bateria em CC.',
  note: 'Nota ou rótulo livre no diagrama.',
} as const satisfies Record<SymbolTooltipId, string>
