
CREATE TABLE department (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	name VARCHAR(150) NOT NULL, 
	description VARCHAR NOT NULL, 
	supervisor UUID, 
	archived BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (name)
)

;
CREATE INDEX ix_department_updated ON department (updated);

CREATE TABLE employee (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	name VARCHAR NOT NULL, 
	department UUID NOT NULL, 
	supervisor UUID, 
	job VARCHAR NOT NULL, 
	category VARCHAR NOT NULL, 
	employment VARCHAR NOT NULL, 
	experience VARCHAR NOT NULL, 
	skills VARCHAR NOT NULL, 
	bio VARCHAR NOT NULL, 
	photo VARCHAR NOT NULL, 
	status VARCHAR NOT NULL, 
	start DATE, 
	notes VARCHAR NOT NULL, 
	presentation JSONB NOT NULL, 
	PRIMARY KEY (id)
)

;
CREATE INDEX ix_employee_updated ON employee (updated);
CREATE INDEX ix_employee_department ON employee (department);

CREATE TABLE account (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	username VARCHAR NOT NULL, 
	digest VARCHAR NOT NULL, 
	role VARCHAR NOT NULL, 
	employee UUID NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (username), 
	UNIQUE (employee), 
	FOREIGN KEY(employee) REFERENCES employee (id)
)

;
CREATE INDEX ix_account_updated ON account (updated);

CREATE TABLE project (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	name VARCHAR NOT NULL, 
	description VARCHAR NOT NULL, 
	kind VARCHAR NOT NULL, 
	seconds INTEGER, 
	status VARCHAR NOT NULL, 
	priority VARCHAR NOT NULL, 
	start DATE, 
	due DATE, 
	manager UUID NOT NULL, 
	notes VARCHAR NOT NULL, 
	schedule TIMESTAMP WITH TIME ZONE, 
	instagram VARCHAR NOT NULL, 
	youtube VARCHAR NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(manager) REFERENCES employee (id)
)

;
CREATE INDEX ix_project_due ON project (due);
CREATE INDEX ix_project_updated ON project (updated);

CREATE TABLE agentidentity (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	employee UUID NOT NULL, 
	provider VARCHAR NOT NULL, 
	configuration JSONB NOT NULL, 
	permissions JSONB NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(employee) REFERENCES employee (id)
)

;
CREATE INDEX ix_agentidentity_updated ON agentidentity (updated);

CREATE TABLE login (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	token VARCHAR NOT NULL, 
	account UUID NOT NULL, 
	expires TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (token), 
	FOREIGN KEY(account) REFERENCES account (id)
)

;
CREATE INDEX ix_login_updated ON login (updated);

CREATE TABLE member (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	project UUID NOT NULL, 
	employee UUID NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (project, employee), 
	FOREIGN KEY(project) REFERENCES project (id), 
	FOREIGN KEY(employee) REFERENCES employee (id)
)

;
CREATE INDEX ix_member_employee ON member (employee);
CREATE INDEX ix_member_updated ON member (updated);
CREATE INDEX ix_member_project ON member (project);

CREATE TABLE unit (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	project UUID NOT NULL, 
	department UUID NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (project, department), 
	FOREIGN KEY(project) REFERENCES project (id), 
	FOREIGN KEY(department) REFERENCES department (id)
)

;
CREATE INDEX ix_unit_department ON unit (department);
CREATE INDEX ix_unit_updated ON unit (updated);
CREATE INDEX ix_unit_project ON unit (project);

CREATE TABLE stage (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	project UUID NOT NULL, 
	name VARCHAR NOT NULL, 
	position INTEGER NOT NULL, 
	department UUID, 
	employee UUID, 
	dependency UUID, 
	start DATE, 
	due DATE, 
	finished TIMESTAMP WITH TIME ZONE, 
	gate BOOLEAN NOT NULL, 
	status VARCHAR NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project) REFERENCES project (id), 
	FOREIGN KEY(department) REFERENCES department (id), 
	FOREIGN KEY(employee) REFERENCES employee (id), 
	FOREIGN KEY(dependency) REFERENCES stage (id)
)

;
CREATE INDEX ix_stage_project ON stage (project);
CREATE INDEX ix_stage_updated ON stage (updated);

CREATE TABLE calendar (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	name VARCHAR NOT NULL, 
	kind VARCHAR NOT NULL, 
	start TIMESTAMP WITH TIME ZONE NOT NULL, 
	"end" TIMESTAMP WITH TIME ZONE NOT NULL, 
	project UUID, 
	employee UUID, 
	notes VARCHAR NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project) REFERENCES project (id), 
	FOREIGN KEY(employee) REFERENCES employee (id)
)

;
CREATE INDEX ix_calendar_start ON calendar (start);
CREATE INDEX ix_calendar_updated ON calendar (updated);

CREATE TABLE activity (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	event VARCHAR NOT NULL, 
	actor UUID, 
	entity UUID NOT NULL, 
	project UUID, 
	detail VARCHAR NOT NULL, 
	changes JSONB NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(actor) REFERENCES employee (id), 
	FOREIGN KEY(project) REFERENCES project (id)
)

;
CREATE INDEX ix_activity_entity ON activity (entity);
CREATE INDEX ix_activity_updated ON activity (updated);
CREATE INDEX ix_activity_project ON activity (project);
CREATE INDEX ix_activity_event ON activity (event);

CREATE TABLE favorite (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	employee UUID NOT NULL, 
	project UUID NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (employee, project), 
	FOREIGN KEY(employee) REFERENCES employee (id), 
	FOREIGN KEY(project) REFERENCES project (id)
)

;
CREATE INDEX ix_favorite_updated ON favorite (updated);

CREATE TABLE agentexecution (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	agent UUID NOT NULL, 
	description VARCHAR NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(agent) REFERENCES agentidentity (id)
)

;
CREATE INDEX ix_agentexecution_updated ON agentexecution (updated);

CREATE TABLE task (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	name VARCHAR NOT NULL, 
	description VARCHAR NOT NULL, 
	project UUID NOT NULL, 
	stage UUID NOT NULL, 
	department UUID NOT NULL, 
	employee UUID, 
	reviewer UUID NOT NULL, 
	status VARCHAR NOT NULL, 
	priority VARCHAR NOT NULL, 
	start DATE, 
	due DATE, 
	estimate FLOAT NOT NULL, 
	actual FLOAT NOT NULL, 
	progress INTEGER NOT NULL, 
	finished TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project) REFERENCES project (id), 
	FOREIGN KEY(stage) REFERENCES stage (id), 
	FOREIGN KEY(department) REFERENCES department (id), 
	FOREIGN KEY(employee) REFERENCES employee (id), 
	FOREIGN KEY(reviewer) REFERENCES employee (id)
)

;
CREATE INDEX ix_task_project ON task (project);
CREATE INDEX ix_task_status ON task (status);
CREATE INDEX ix_task_due ON task (due);
CREATE INDEX ix_task_employee ON task (employee);
CREATE INDEX ix_task_stage ON task (stage);
CREATE INDEX ix_task_updated ON task (updated);
CREATE INDEX ix_task_department ON task (department);

CREATE TABLE notification (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	activity UUID NOT NULL, 
	employee UUID NOT NULL, 
	seen BOOLEAN NOT NULL, 
	reminder VARCHAR, 
	PRIMARY KEY (id), 
	FOREIGN KEY(activity) REFERENCES activity (id), 
	FOREIGN KEY(employee) REFERENCES employee (id), 
	UNIQUE (reminder)
)

;
CREATE INDEX ix_notification_updated ON notification (updated);
CREATE INDEX ix_notification_employee ON notification (employee);

CREATE TABLE dependency (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	task UUID NOT NULL, 
	requires UUID NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (task, requires), 
	FOREIGN KEY(task) REFERENCES task (id), 
	FOREIGN KEY(requires) REFERENCES task (id)
)

;
CREATE INDEX ix_dependency_updated ON dependency (updated);
CREATE INDEX ix_dependency_task ON dependency (task);

CREATE TABLE deliverable (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	task UUID NOT NULL, 
	number INTEGER NOT NULL, 
	note VARCHAR NOT NULL, 
	url VARCHAR NOT NULL, 
	author UUID NOT NULL, 
	status VARCHAR NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (task, number), 
	FOREIGN KEY(task) REFERENCES task (id), 
	FOREIGN KEY(author) REFERENCES employee (id)
)

;
CREATE INDEX ix_deliverable_task ON deliverable (task);
CREATE INDEX ix_deliverable_updated ON deliverable (updated);

CREATE TABLE comment (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	project UUID, 
	task UUID, 
	employee UUID, 
	author UUID NOT NULL, 
	note VARCHAR NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project) REFERENCES project (id), 
	FOREIGN KEY(task) REFERENCES task (id), 
	FOREIGN KEY(employee) REFERENCES employee (id), 
	FOREIGN KEY(author) REFERENCES employee (id)
)

;
CREATE INDEX ix_comment_project ON comment (project);
CREATE INDEX ix_comment_updated ON comment (updated);

CREATE TABLE asset (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	version UUID, 
	project UUID NOT NULL, 
	task UUID, 
	name VARCHAR NOT NULL, 
	size INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(version) REFERENCES deliverable (id), 
	FOREIGN KEY(project) REFERENCES project (id), 
	FOREIGN KEY(task) REFERENCES task (id)
)

;
CREATE INDEX ix_asset_project ON asset (project);
CREATE INDEX ix_asset_updated ON asset (updated);

CREATE TABLE review (
	id UUID NOT NULL, 
	created TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated TIMESTAMP WITH TIME ZONE NOT NULL, 
	version UUID NOT NULL, 
	reviewer UUID NOT NULL, 
	decision VARCHAR NOT NULL, 
	note VARCHAR NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (version), 
	FOREIGN KEY(version) REFERENCES deliverable (id), 
	FOREIGN KEY(reviewer) REFERENCES employee (id)
)

;
CREATE INDEX ix_review_updated ON review (updated);
ALTER TABLE department ADD FOREIGN KEY(supervisor) REFERENCES employee (id);
ALTER TABLE employee ADD FOREIGN KEY(department) REFERENCES department (id);
ALTER TABLE employee ADD FOREIGN KEY(supervisor) REFERENCES employee (id);
