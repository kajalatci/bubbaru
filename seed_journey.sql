-- ORIGINAL DRAFT content, general guidance only. Have a doctor review and edit it, then run:
--   update journey set reviewed = true;   (or per row)
insert into journey(stage_key,stage_title,stage_order,heading,body) values
('preg-t1','Pregnancy: first trimester',1,'Book your first antenatal visit','See your doctor early. Ask which tests are advised and which supplements are right for you.'),
('preg-t1','Pregnancy: first trimester',1,'Check before taking any medicine','Do not start or stop any medicine, herb or supplement without asking your doctor first.'),
('preg-t1','Pregnancy: first trimester',1,'Rest and eat small, regular meals','Nausea and tiredness are common. If you cannot keep fluids down, call your doctor.'),
('preg-t2','Pregnancy: second trimester',2,'Keep every checkup and scan your doctor advises','Write your questions down before each visit.'),
('preg-t2','Pregnancy: second trimester',2,'Gentle movement','Ask your doctor what activity suits you, such as walking.'),
('preg-t2','Pregnancy: second trimester',2,'Start planning','Look at maternity leave, hospital choice and costs.'),
('preg-t3','Pregnancy: third trimester',3,'Prepare your hospital bag','Documents, clothes for you and the baby, and phone numbers.'),
('preg-t3','Pregnancy: third trimester',3,'Know when to call your doctor','Ask your doctor for the warning signs, and save the hospital number in your phone.'),
('preg-t3','Pregnancy: third trimester',3,'Plan help at home','Agree who will help with cooking, night care and the nanny routine.'),
('baby-0-3','Baby: 0 to 3 months',4,'Feeding','Feed as your doctor advises and watch wet nappies.'),
('baby-0-3','Baby: 0 to 3 months',4,'Safe sleep','Place the baby on their back on a firm, flat surface with nothing loose in the cot.'),
('baby-0-3','Baby: 0 to 3 months',4,'Fever in a young baby is an emergency','Fever under 3 months needs a doctor straight away.'),
('baby-4-6','Baby: 4 to 6 months',5,'Ask your doctor when to start solids','Do not start solids early without medical advice.'),
('baby-4-6','Baby: 4 to 6 months',5,'Tummy time and play','Short, supervised play periods help strength and development.'),
('baby-7-12','Baby: 7 to 12 months',6,'First foods','Introduce one new food at a time and avoid honey and whole nuts.'),
('baby-7-12','Baby: 7 to 12 months',6,'Baby-proof the home','Cover sockets, secure furniture and keep small objects out of reach.'),
('baby-13-24','Baby: 1 to 2 years',7,'Family foods and a routine','Regular meals, nap times and a simple bedtime routine.'),
('baby-13-24','Baby: 1 to 2 years',7,'Start gentle toilet awareness','Wait for readiness signs and stay relaxed.');
