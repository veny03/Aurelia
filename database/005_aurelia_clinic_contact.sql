begin;

insert into aurelia.knowledge_base
    (knowledge_id, active, category, title, question, answer, keywords, priority)
values
    ('aurelia-owner-location', true, 'faq', 'Planned Aurelia clinic location',
     'Where is the clinic and what is the street address?',
     'Ikeja GRA, Lagos is the planned area for Aurelia Specialist Clinic. The street address is pending confirmation. Email damilolaotitokoro@gmail.com for location and directions before travelling.',
     'where location address street directions maps parking find clinic branch travel transport Ikeja GRA Lagos visit', 100),
    ('aurelia-owner-contact', true, 'faq', 'Aurelia clinic contact email',
     'What is the clinic email address and how can I contact the care team?',
     'Email damilolaotitokoro@gmail.com to reach the Aurelia care team about consultations, availability, directions, or an existing request.',
     'contact email mail reach care team write inbox clinic enquiries inquiries questions', 100),
    ('aurelia-owner-hours', true, 'faq', 'Clinic consultation hours',
     'What are the clinic opening hours and is Aurelia open on weekends?',
     'The planned consultation hours are Monday through Friday, 9:00 a.m. to 5:00 p.m. West Africa Time (WAT). Weekend and clinic closure dates are outside the schedule. Email damilolaotitokoro@gmail.com to confirm availability before visiting.',
     'hours opening closing open close time weekdays weekends Saturday Sunday holidays today schedule Lagos WAT Monday Friday', 100)
on conflict (knowledge_id) do update set
    active = excluded.active,
    title = excluded.title,
    question = excluded.question,
    answer = excluded.answer,
    keywords = excluded.keywords,
    priority = excluded.priority,
    updated_at = current_timestamp
where (knowledge_base.active, knowledge_base.title, knowledge_base.question, knowledge_base.answer,
       knowledge_base.keywords, knowledge_base.priority) is distinct from
      (excluded.active, excluded.title, excluded.question, excluded.answer, excluded.keywords, excluded.priority);

update aurelia.knowledge_base
set active = false, updated_at = current_timestamp
where knowledge_id in ('aurelia-faq-opening-hours', 'aurelia-faq-location') and active;

commit;
