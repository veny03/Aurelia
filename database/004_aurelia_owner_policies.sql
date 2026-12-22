begin;

-- The owner handbook sets these launch policies. Review them against staffing
-- and the confirmed premises before activating these customer-facing entries.
insert into aurelia.knowledge_base
    (knowledge_id, active, category, title, question, answer, keywords, price, currency, priority)
values
    ('aurelia-owner-hours', false, 'faq', 'Clinic opening hours',
     'What are the clinic hours and is Aurelia open on weekends?',
     'Aurelia’s consultation hours are Monday through Friday, 9:00 a.m. to 5:00 p.m. West Africa Time. Weekend and clinic closure dates are outside the online booking schedule.',
     'hours opening closing open close time weekdays weekends Saturday Sunday holidays today schedule', null, null, 100),
    ('aurelia-owner-fee', false, 'pricing', 'Initial consultation fee',
     'How much does a dental, dermatology, or wellness consultation cost?',
     'The initial consultation costs NGN 15,000 for dental care, dermatology, or wellness. The care team quotes any treatment, tests, or products separately before you decide to proceed.',
     'price prices pricing cost costs fee fees tariff charge quote estimate consultation payment amount dental dermatology wellness', '15000', 'NGN', 100),
    ('aurelia-owner-payment', false, 'pricing', 'Consultation payment and deposits',
     'How do I pay and is a deposit required to book?',
     'Pay the consultation fee at the clinic using the care team’s payment instructions. Online booking reserves your slot without taking a payment or deposit.',
     'pay payment payments methods cash card transfer online fee deposit prepay charge', null, null, 100),
    ('aurelia-owner-insurance', false, 'policy', 'Insurance and self-pay consultations',
     'Does Aurelia accept insurance or bill HMOs directly?',
     'Consultations are self-pay at launch. Ask the care team about obtaining a receipt if you plan to submit a reimbursement claim to your insurer.',
     'insurance insurer plan health HMO claims reimbursement receipt cover direct billing payment insurance coverage', null, null, 100),
    ('aurelia-owner-booking', false, 'policy', 'Booking directly on the Aurelia website',
     'Can I book online and when is an appointment confirmed?',
     'Use Book a time on the Aurelia website to reserve a 30-minute consultation. Bookings open from 24 hours to 30 days ahead. Save the reference shown when your appointment is confirmed. You can also request a callback through the website.',
     'booking book appointment confirmation confirmed online calendar 30 minutes slot reserve callback reference', null, null, 100),
    ('aurelia-owner-changes', false, 'policy', 'Appointment changes',
     'How do I cancel or reschedule an appointment?',
     'Contact the care team with your booking reference at least 24 hours before your appointment when possible. For a same-day change, contact the team as soon as you can. There is no cancellation fee at launch.',
     'change cancel cancellation reschedule postpone refund existing confirmed appointment move booking 24 hours policy fee', null, null, 100)
on conflict (knowledge_id) do nothing;

commit;
