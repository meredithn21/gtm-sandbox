# The Unified Open Banking API Platform | Quiltt

Trusted By:

Case Study

## Unify Your Fintech Stack

Instant DemoStart Building

Connect Accounts

UNIFIED API

Best-in-class data providers

1 hassle-free integration

1 simple contract

Enrich Data

## All the best providers through one API and one contract

### One Hassle-Free Integration

Say goodbye to multiple APIs – connect once to Quiltt and unlock a world of financial data and services.

### Best in Class Data Providers

Access a curated selection of top-tier financial data sources through a single, unified interface.

### One Simple Contract

Streamline your operations with a single agreement covering all your data and enrichment needs.

Instant Demo

### How it Works

Choose your Data Aggregators

Enhance with Enrichment Providers

Effortless User Onboarding

Connect with a Single Integration

### Partner with the best in fintech

Select the ideal financial data aggregators to fuel your product. Our partners include industry leaders MX, Finicity and Akoya. Choose one or multiple providers to optimize bank coverage and enhance the user experience.

Instant Demo

### Enhance with Enrichment Providers

Go beyond raw transaction data. Leverage Quiltt's enrichment providers to categorize transactions, identify spending patterns, and derive valuable insights to fuel your product features.

Instant Demo

APPLE.COM/BILL 345-345-JL6 WA

Apple

$ 42,58

Entertainment and recreation

Merchant

Apple

Website

Apple.com

Category

Technology and  Recreation

Recurrence

N/A

Location

401 - Michigan Ave, Chicago, IL

### Effortless User Onboarding and Data Access

Embed the Quiltt Connector into your application for a seamless user experience. With pre-built integrations and a user-friendly interface, the Connector enables secure authentication, account linking, and data access—all without writing a single line of integration code. Choose from our HTML, React, React Native, Flutter, iOS, or Android SDKs to tailor the experience to your tech stack.

Instant Demo

HTML

React

iOS

React Native

Flutter

Android

<script src="https://cdn.quiltt.io/v1/connector.js"></script>

<button quiltt-button="YOUR_CONNECTOR_ID">Connect Now</button>

import { QuilttButton } from '@quiltt/react';

export const App = () => { return ( <QuilttButton connectorId="YOUR_CONNECTOR_ID"> Connect Now </QuilttButton> ); };

export default App;

import SwiftUI import QuilttConnector import WebKit

struct ConnectorView: View { var body: some View { QuilttWebView() } }

struct QuilttWebView: UIViewRepresentable { func makeUIView(context: Context) -> WKWebView { let config = QuilttConnectorConnectConfiguration( connectorId: "YOUR_CONNECTOR_ID", appLauncherUrl: "YOUR_HTTPS_UNIVERSAL_LINK" )

let quilttConnector = QuilttConnector() return quilttConnector.connect( config: config, onExitSuccess: { metadata in print("Connected: \(metadata.connectionId ?? "")") } ) }

func updateUIView(_ uiView: WKWebView, context: Context) {} }

import { QuilttConnector } from '@quiltt/react-native';

export const ConnectorScreen = ({ navigation }) => { return ( <QuilttConnector connectorId="YOUR_CONNECTOR_ID" appLauncherUrl="YOUR_HTTPS_APP_LINK" onExitSuccess={(metadata) => { console.log('Connected:', metadata.connectionId); navigation.navigate('Home'); }} /> ); };

import 'package:quiltt_connector/quiltt_connector.dart'; import 'package:quiltt_connector/configuration.dart';

void connectWithQuiltt(BuildContext context) { final config = QuilttConnectorConfiguration( connectorId: "YOUR_CONNECTOR_ID", appLauncherUrl: "YOUR_HTTPS_APP_LINK" );

QuilttConnector().connect( context, config, onExitSuccess: (event) { print("Connected: ${event.eventMetadata.connectionId}"); }, ); }

import androidx.compose.runtime.Composable import androidx.compose.ui.platform.LocalContext import androidx.compose.ui.viewinterop.AndroidView import app.quiltt.connector.QuilttConnector import app.quiltt.connector.QuilttConnectorConnectConfiguration

@Composable fun QuilttConnectorView() { val config = QuilttConnectorConnectConfiguration( connectorId = "YOUR_CONNECTOR_ID", appLauncherUrl = "YOUR_HTTPS_APP_LINK" )

val quilttConnector = QuilttConnector(LocalContext.current)

AndroidView(factory = { quilttConnector.connect( config = config, onExitSuccess = { metadata -> println("Connected: ${metadata.connectionId}") } ) }) }

### Streamline Your Integration

Forget about complex integrations with multiple providers. Quiltt's unified API simplifies the process, allowing you to connect with your chosen aggregators through one seamless integration.

Instant Demo

### Learn with our resources

Blog

#### Your bank connection failed. Switching aggregators may not fix it.

When a bank connection fails, teams often blame the aggregator. But connectivity is determined institution by institution. An aggregator that works well at one bank may struggle at another. Switching providers trades one set of gaps for another. There are better ways to make sure your users can connect to their accounts.

Blog

#### The Model Is the Commodity. The Pipe Isn't.

Frontier AI models have converged. Two teams, same API, same compute. The only variable left is what data they feed it. This post makes the case that the real competitive moat in AI-powered financial services isn't the model. It's the data pipeline: the connections, normalization, enrichment, and licensing agreements that determine whether a model has something worth reasoning over in the first place.

Blog

#### Why Top Personal Finance Apps Made This Infra Choice

Single-aggregator feels like the obvious starting point. The docs are clean, the integration is fast, and coverage looks solid until your first users try to link a bank you can't reach. It turns out that multi-aggregator orchestration should be a day-one decision. Here's what it actually takes to get your data architecture right without staffing an entire infrastructure team.

### Frequently Asked Questions

Instant Demo

Why wouldn't I just build direct integrations with each financial institution?

What advantages does Quiltt offer over direct provider integration?

Can I start with one provider and add more later?

Can I bring my own keys?

Do I need separate contracts with each data provider?

Why should I use Quiltt instead of integrating directly with data providers?

Do I need my own API keys from the data providers?

What platforms and technologies does Quiltt support?
