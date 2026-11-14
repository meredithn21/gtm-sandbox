API basics | Adobe Workfront

DocumentationWorkfrontWorkfront Guide

# API basics

Last update: October 16, 2026

- Topics:

- APIs

- Administration

- Integrations

- Workfront API

CREATED FOR:

- Developer

NOTE

The examples in this article include <supported-version>. Replace this with the version of the Workfront API that you want to use.

For the Workfront API versioning and support schedule, see API versioning and support schedule.

The goal for the Adobe Workfront API is to simplify building integrations with Workfront by introducing a REST-ful architecture that operates over HTTP. This document assumes you are familiar with REST and JSON responses and describes the approach taken by the Workfront API.

A familiarity with the Workfront schema will assist you in understanding the database relationships that can be utilized to pull data out of Workfront for integration purposes.

## Limits and Guidelines

To ensure consistent Workfront on-demand system performance, the Workfront API limits concurrent API threads. This guardrail prevents system problems caused by abusive API calls. The Sandbox environment has the same concurrent API thread limit in place, allowing customers and partners to accurately test API calls before releasing code to production.

For production, preview, and test drive environments end user requests have a maximum URI length of 8892 bytes because they’re being routed through the Workfront CDN (Akamai). This limit only applies to URIs that are routed through the CDN.

### Disclaimer

Any use of the API should be tested in the Workfront beta environment prior to being run in the production environment. If any customer uses the API for a process that Workfront reasonably believes to be burdensome to the on-demand software (i.e., the process causes a materially negative effect on the performance of the software for other customers), Workfront reserves the right to request that the customer discontinues that process. If the customer does not comply and the problem persists, Workfront reserves the right to terminate the process.

## Workfront API URL

For information about the URL that you will use to call the Workfront API, see Domain format for Adobe Workfront API calls.

## REST Basics

This section provides a high-level introduction of how to interact with the Workfront REST API for the following REST principles:

### Object URI

Each object in the system is given a unique URI consisting of the object type and the ID. The following examples show URIs describing three unique objects:

/attask/api/<supported-version>/project/4c78821c0000d6fa8d5e52f07a1d54d0 /attask/api/<supported-version>/task/4c78821c0000d6fa8d5e52f07a1d54d1 /attask/api/<supported-version>/issue/4c78821c0000d6fa8d5e52f07a1d54d2

The object type is case insensitive and can be either the abbreviated ObjCode (such as proj) or the alternate object name (project).

For a list of objects, valid ObjCodes, and object fields, see API Explorer.

NOTE

In the context of the Workfront API, a custom form is a Category object, and a custom field is a Parameter object.

### Operations

Objects are manipulated by sending an HTTP request to their unique URI. The operation to be performed is specified by the HTTP method.

The standard HTTP methods correspond to the following operations:

- GET - Retrieves an object by ID, searches for all objects by a query, runs reports, or executes named queries

- POST - Inserts a new object

- PUT - Edits an existing object

- DELETE - Deletes an object

In order to work around client deficiencies or protocol length limits, the method parameter can be used to override HTTP behavior. For example, a GET operation may be implemented by posting the following URI:

GET /attask/api/<supported-version>/project?id=4c78...54d0&method=get GET /attask/api/<supported-version>/project/4c78...54d0?method=get

### Response

Each request is given a response in JSON format. The response has either a data attribute if the request was successful or an error attribute if there was a problem. For example, the request

GET /attask/api/<supported-version>/proj/4c7c08b20000002de5ca1ebc19edf2d5

returns a JSON response similar to the following:

{ "data": [ { "percentComplete": 0, "status": "CUR", "priority": 2, "name": "Brand New Project", "ID": "4c7c08b20000002de5ca1ebc19edf2d5" } ] }

NOTE

When executing a GET request through your browser’s address bar, it is not necessary to include the sessionID as part of the request.

Special security has been added around PUT, POST, and DELETE requests. Any request that results in writing to or deleting from the database can only be executed if the sessionID=abc123 is included in the URI. The following examples show how this would look for a DELETE request:

GET /attask/api/<supported-version>/project?id=4c78...54d0&method=delete&sessionID=abc123 GET /attask/api/<supported-version>/project/4c78...54d0?method=delete&sessionID=abc123

### Authentication

The API authenticates each request to ensure that the client has access to view or modify a requested object.

Authentication is performed by passing in a session ID which can be given using one the following methods:

#### Request Header Authentication

The preferred method of authentication is to pass a request header named SessionID containing the session token. This has the advantage of being safe against Cross-site Request Forgery (CSRF) attacks and not interfering with the URI for caching purposes.

The following is an example of a request header:

GET /attask/api/<supported-version>/project/search SessionID: abc1234

#### Cookie-Based Authentication

The API uses the same cookie-based authentication that is used by the web UI to the system. Where, if a client logs into Workfront using the web UI, any AJAX calls made from within the same browser uses the same authentication.

NOTE

In order to protect against the possibility of CSRF (Cross Site Request Forgery) attacks, this method of authentication is only available for read-only operations.

